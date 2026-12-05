const MAX_INDEXED_TEXT = 100_000;
const MAX_METADATA_TEXT = 20_000;

const decodePdfLiteral = (value: string): string => value
  .replace(/\\([nrtbf()\\])/g, (_, char: string) => ({
    n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\',
  }[char] || char))
  .replace(/\\([0-7]{1,3})/g, (_, octal: string) => String.fromCharCode(parseInt(octal, 8)));

const pdfOperators = (source: string): string[] => {
  const text: string[] = [];
  const strings = /\(((?:\\.|[^\\)])*)\)\s*Tj|\[((?:\\.|[^\]])*)\]\s*TJ/g;
  let match: RegExpExecArray | null;
  while ((match = strings.exec(source)) !== null) {
    const part = match[1] !== undefined
      ? decodePdfLiteral(match[1])
      : [...(match[2] || '').matchAll(/\(((?:\\.|[^\\)])*)\)/g)]
        .map(item => decodePdfLiteral(item[1])).join('');
    if (part.trim()) text.push(part);
  }
  return text;
};

const extractPdfText = async (buffer: ArrayBuffer): Promise<string> => {
  const source = new TextDecoder('latin1').decode(buffer);
  const text = pdfOperators(source);
  const streams = /\/Filter\s*\/FlateDecode[\s\S]{0,160}?stream\r?\n/g;
  let match: RegExpExecArray | null;
  while ((match = streams.exec(source)) !== null) {
    const start = streams.lastIndex;
    const end = source.indexOf('endstream', start);
    if (end < 0) continue;
    const compressed = Uint8Array.from(source.slice(start, end).replace(/[\r\n]+$/, ''), char => char.charCodeAt(0) & 0xff);
    try {
      const decompressor = new DecompressionStream('deflate');
      const readable = new Blob([compressed]).stream().pipeThrough(decompressor);
      text.push(...pdfOperators(new TextDecoder('latin1').decode(await new Response(readable).arrayBuffer())));
    } catch (error) {
      console.warn('A compressed PDF text stream could not be decoded.', error);
    }
    streams.lastIndex = end + 'endstream'.length;
  }
  return text.join('\n').replace(/\s+/g, ' ').trim().slice(0, MAX_INDEXED_TEXT);
};

const xmlText = (xml: string): string => [...xml.matchAll(/<(?:[A-Za-z0-9_]+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:[A-Za-z0-9_]+:)?t>/gi)]
  .map(match => match[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'"))
  .join(' ');

const extractOfficeZipXmlFiles = async (
  buffer: ArrayBuffer,
  wanted: (name: string) => boolean,
): Promise<{ name: string; xml: string }[]> => {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let endOffset = -1;
  for (let offset = Math.max(0, bytes.length - 65_557); offset <= bytes.length - 4; offset += 1) {
    if (view.getUint32(offset, true) === 0x06054b50) endOffset = offset;
  }
  if (endOffset < 0) return [];
  const entryCount = view.getUint16(endOffset + 10, true);
  let cursor = view.getUint32(endOffset + 16, true);
  const decoder = new TextDecoder();
  const extracted: { name: string; xml: string }[] = [];
  for (let i = 0; i < entryCount && cursor + 46 <= bytes.length; i += 1) {
    if (view.getUint32(cursor, true) !== 0x02014b50) break;
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = decoder.decode(bytes.slice(cursor + 46, cursor + 46 + nameLength));
    if (wanted(name) && localOffset + 30 <= bytes.length) {
      const localNameLength = view.getUint16(localOffset + 26, true);
      const localExtraLength = view.getUint16(localOffset + 28, true);
      const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
      const compressed = bytes.slice(dataOffset, dataOffset + compressedSize);
      let content = compressed;
      if (method === 8) {
        const decompressor = new DecompressionStream('deflate-raw');
        const readable = new Blob([compressed]).stream().pipeThrough(decompressor);
        content = new Uint8Array(await new Response(readable).arrayBuffer());
      } else if (method !== 0) {
        throw new Error(`Unsupported compression method in ${name}.`);
      }
      extracted.push({ name, xml: decoder.decode(content) });
    }
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return extracted;
};

const extractOfficeZipText = async (buffer: ArrayBuffer, fileName: string): Promise<string> => {
  const isWord = /\.docx$/i.test(fileName);
  const isSheet = /\.xlsx$/i.test(fileName);
  const isSlides = /\.pptx$/i.test(fileName);
  const files = await extractOfficeZipXmlFiles(buffer, name =>
    isWord ? /^word\/(document|header\d*|footer\d*)\.xml$/i.test(name)
      : isSheet ? /^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/i.test(name)
        : isSlides ? /^ppt\/slides\/slide\d+\.xml$/i.test(name) : false);
  return files.map(file => xmlText(file.xml)).join(' ').replace(/\s+/g, ' ').trim().slice(0, MAX_INDEXED_TEXT);
};

export const extractXlsxRows = async (file: File): Promise<string[][][]> => {
  const files = await extractOfficeZipXmlFiles(await file.arrayBuffer(), name =>
    /^xl\/(sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/i.test(name));
  const sharedStringsFile = files.find(item => /sharedStrings\.xml$/i.test(item.name));
  const sharedStrings = sharedStringsFile
    ? [...sharedStringsFile.xml.matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/gi)].map(match => xmlText(match[1]))
    : [];
  return files.filter(item => /worksheets\/sheet\d+\.xml$/i.test(item.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    .map(({ xml }) => [...xml.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/gi)].map(rowMatch => {
      const cells: string[] = [];
      for (const cellMatch of rowMatch[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/gi)) {
        const reference = cellMatch[1].match(/\br="([A-Z]+)\d+"/i)?.[1]?.toUpperCase() || '';
        let column = 0;
        for (const char of reference) column = column * 26 + char.charCodeAt(0) - 64;
        if (!column) continue;
        const type = cellMatch[1].match(/\bt="([^"]+)"/i)?.[1] || '';
        const rawValue = cellMatch[2].match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/i)?.[1] || '';
        let value = rawValue;
        if (type === 's') value = sharedStrings[Number(rawValue)] || '';
        else if (type === 'inlineStr') value = xmlText(cellMatch[2]);
        else value = rawValue.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
        cells[column - 1] = value;
      }
      return cells;
    }));
};

export const extractReadableFileText = async (file: File): Promise<string> => {
  if (file.type.startsWith('text/') || /\.(txt|csv|json|xml|html|md)$/i.test(file.name)) {
    return (await file.text()).replace(/\s+/g, ' ').trim().slice(0, MAX_INDEXED_TEXT);
  }
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    return extractPdfText(await file.arrayBuffer());
  }
  if (/\.(docx|xlsx|pptx)$/i.test(file.name)) {
    return extractOfficeZipText(await file.arrayBuffer(), file.name);
  }
  return '';
};

export const extractIndexedFileText = async (file: File): Promise<string> => {
  const localText = await extractReadableFileText(file);
  const needsVisionExtraction = file.type.startsWith('image/') || file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (!needsVisionExtraction) return localText;
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read the selected document.'));
    reader.onerror = () => reject(reader.error || new Error('Could not read the selected document.'));
    reader.readAsDataURL(file);
  });
  const match = dataUrl.match(/^data:([^;]+);base64,(.*)$/);
  if (!match) return localText;
  try {
    const response = await fetch('/api/gemini-chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        task: 'extract_document_text',
        prompt: 'Extract all readable text from this policy, SOP, certificate, license, or legal notice. Preserve clause numbers, names, dates, and headings. Return only the extracted text.',
        fileBase64: match[2],
        mimeType: match[1],
      }),
    });
    if (!response.ok) throw new Error(`Document text extraction failed (${response.status}).`);
    const payload = await response.json() as { reply?: string };
    const text = String(payload.reply || '').trim();
    return (text || localText).slice(0, MAX_INDEXED_TEXT);
  } catch (error) {
    if (localText.length >= 40) {
      console.warn('AI text extraction failed; using text extracted locally from the file.', error);
      return localText;
    }
    throw error;
  }
};

export const documentSearchMetadata = (extractedText: string) => ({
  extractedText: extractedText.slice(0, MAX_METADATA_TEXT),
  indexedAt: new Date().toISOString(),
});
