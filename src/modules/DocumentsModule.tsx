import React, { useEffect, useRef, useState } from 'react';
import { 
  FolderOpen, Search, UploadCloud, FileCheck, Shield, Users, Settings, HardHat, Download
} from 'lucide-react';
import { documentSearchMetadata, extractReadableFileText } from './documentTextIndex';

type DocumentRestGet = (path: string) => Promise<any>;
type DocumentRestSet = (collection: string, id: string, data: any) => Promise<any>;

interface SavedDocument {
  id: string;
  name: string;
  department: string;
  fileName: string;
  mimeType: string;
  size: number;
  chunkCount: number;
  validUpTo: string;
  status: string;
  uploadedAt: string;
  extractedText?: string;
  indexedAt?: string;
}

// ============================================================
// PROPS
// ============================================================
interface DocumentsModuleProps {
  activeSubModule: string;
  selectedUnit: string;
  unitFullName: string;
  selectedYear: string;
  userRole: string;
  restGet?: DocumentRestGet;
  restSet?: DocumentRestSet;
}

// ============================================================
// CONFIGURATION
// ============================================================
const DEPARTMENTS: Record<string, { title: string; icon: any; color: string; bg: string; border: string }> = {
  doc_hr: { 
    title: 'HR', 
    icon: Users, 
    color: 'text-blue-600', 
    bg: 'bg-blue-50', 
    border: 'border-blue-200' 
  },
  doc_admin: { 
    title: 'Admin', 
    icon: Settings, 
    color: 'text-gray-600', 
    bg: 'bg-gray-50', 
    border: 'border-gray-200' 
  },
  doc_social: { 
    title: 'Social', 
    icon: Shield, 
    color: 'text-purple-600', 
    bg: 'bg-purple-50', 
    border: 'border-purple-200' 
  },
  doc_environment: { 
    title: 'Environment', 
    icon: FileCheck, 
    color: 'text-emerald-600', 
    bg: 'bg-emerald-50', 
    border: 'border-emerald-200' 
  },
  doc_fire_safety: { 
    title: 'Fire, Health & Safety', 
    icon: HardHat, 
    color: 'text-orange-600', 
    bg: 'bg-orange-50', 
    border: 'border-orange-200' 
  },
};

// ============================================================
// COMPONENT
// ============================================================
const DocumentsModule: React.FC<DocumentsModuleProps> = ({ 
  activeSubModule, 
  selectedUnit, 
  unitFullName, 
  selectedYear, 
  userRole,
  restGet,
  restSet,
}) => {
  const isViewer = userRole === 'viewer';
  const [searchQuery, setSearchQuery] = useState('');
  const [documents, setDocuments] = useState<SavedDocument[]>([]);
  const [documentName, setDocumentName] = useState('');
  const [validUpTo, setValidUpTo] = useState('');
  const [documentStatus, setDocumentStatus] = useState('Compliant');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [documentError, setDocumentError] = useState('');
  const uploadInput = useRef<HTMLInputElement>(null);
  
  // Fallback to HR if submodule is not matched
  const activeDept = DEPARTMENTS[activeSubModule] || DEPARTMENTS.doc_hr;
  const ModeIcon = activeDept.icon;
  const storageId = `${selectedUnit}_${selectedYear}_documents_${activeSubModule}`;
  const loadLocalDocuments = () => {
    try {
      const cached = JSON.parse(localStorage.getItem(`documents_index_${storageId}`) || 'null');
      return Array.isArray(cached) ? cached as SavedDocument[] : [];
    } catch (error) {
      console.warn('Could not read locally cached document search metadata.', error);
      return [];
    }
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setDocuments([]);
    setDocumentError('');
    if (!restGet) {
      setDocuments(loadLocalDocuments());
      setLoading(false);
      setDocumentError('Document storage is unavailable.');
      return () => { active = false; };
    }
    void restGet(`inventory_data/${storageId}`).then(saved => {
      if (!active) return;
      const rows = saved?.data?.documents;
      setDocuments(Array.isArray(rows) ? rows : []);
      if (Array.isArray(rows)) {
        try { localStorage.setItem(`documents_index_${storageId}`, JSON.stringify(rows)); }
        catch (error) { console.warn('Could not cache document search metadata locally.', error); }
      }
    }).catch(error => {
      if (!active) return;
      console.error('Could not load saved documents.', error);
      setDocuments(loadLocalDocuments());
      setDocumentError(error instanceof Error ? error.message : 'Could not load saved documents.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [restGet, storageId]);

  useEffect(() => {
    const acknowledgeSavedDocuments = (event: Event) => {
      const request = event as CustomEvent<{ promises: Promise<boolean>[] }>;
      request.detail.promises.push(Promise.resolve(true));
    };
    window.addEventListener('portal-save-request', acknowledgeSavedDocuments);
    return () => window.removeEventListener('portal-save-request', acknowledgeSavedDocuments);
  }, []);

  const saveDocuments = async (next: SavedDocument[]) => {
    if (!restSet) throw new Error('Document storage is unavailable.');
    await restSet('inventory_data', storageId, {
      unit: selectedUnit,
      year: selectedYear,
      moduleId: 'documents_repository',
      subModule: activeSubModule,
      data: { documents: next },
      updatedAt: new Date().toISOString(),
    });
    setDocuments(next);
    try { localStorage.setItem(`documents_index_${storageId}`, JSON.stringify(next)); }
    catch (error) { console.warn('Could not cache document search metadata locally.', error); }
    window.dispatchEvent(new CustomEvent('inventory-data-changed'));
  };

  const uploadDocument = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    if (!documentName.trim()) {
      setDocumentError('Enter a document or policy name before uploading.');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setDocumentError('Files must be 3 MB or smaller.');
      return;
    }
    if (!file.type.startsWith('image/') && !/\.(pdf|doc|docx|xls|xlsx|csv|txt)$/i.test(file.name)) {
      setDocumentError('Upload a PDF, Office document, spreadsheet, CSV, text file, or image.');
      return;
    }
    if (!restSet) {
      setDocumentError('Document storage is unavailable.');
      return;
    }
    setDocumentError('');
    setSaving(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read the selected file.'));
        reader.onerror = () => reject(reader.error || new Error('Could not read the selected file.'));
        reader.readAsDataURL(file);
      });
      const readableText = await extractReadableFileText(file);
      const id = `doc_${selectedUnit}_${selectedYear}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const chunkSize = 512 * 1024;
      const chunks = Array.from({ length: Math.ceil(dataUrl.length / chunkSize) }, (_, index) =>
        dataUrl.slice(index * chunkSize, (index + 1) * chunkSize));
      await Promise.all(chunks.map((content, index) => restSet('document_files', `${id}_${index}`, {
        unit: selectedUnit,
        year: selectedYear,
        moduleId: 'documents_repository_attachment',
        attachmentId: id,
        index,
        chunkCount: chunks.length,
        content,
      })));
      await restSet('document_search_index', id, {
        unit: selectedUnit,
        year: selectedYear,
        moduleId: 'documents_repository',
        subModule: activeSubModule,
        name: documentName.trim(),
        fileName: file.name,
        data: { name: documentName.trim(), fileName: file.name, department: activeDept.title, status: documentStatus, extractedText: readableText },
        updatedAt: new Date().toISOString(),
      });
      const entry: SavedDocument = {
        id,
        name: documentName.trim(),
        department: activeDept.title,
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        size: file.size,
        chunkCount: chunks.length,
        validUpTo,
        status: documentStatus,
        uploadedAt: new Date().toISOString(),
        ...documentSearchMetadata(`${documentName.trim()} ${file.name} ${activeDept.title} ${documentStatus} ${readableText}`),
      };
      await saveDocuments([entry, ...documents]);
      setDocumentName('');
      setValidUpTo('');
      setDocumentStatus('Compliant');
    } catch (error) {
      console.error('Could not save uploaded document.', error);
      setDocumentError(error instanceof Error ? error.message : 'Could not save uploaded document.');
    } finally {
      setSaving(false);
    }
  };

  const downloadDocument = async (entry: SavedDocument) => {
    if (!restGet) {
      setDocumentError('Document storage is unavailable.');
      return;
    }
    setDocumentError('');
    try {
      const chunks = await Promise.all(Array.from({ length: entry.chunkCount }, (_, index) =>
        restGet(`document_files/${entry.id}_${index}`)));
      const contents = chunks.map(chunk => chunk?.content);
      if (contents.some(content => typeof content !== 'string')) throw new Error('The saved file is incomplete.');
      const blob = await fetch((contents as string[]).join('')).then(response => response.blob());
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = entry.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      console.error('Could not download saved document.', error);
      setDocumentError(error instanceof Error ? error.message : 'Could not download saved document.');
    }
  };

  const filteredDocuments = documents.filter(entry =>
    `${entry.name} ${entry.fileName} ${entry.department} ${entry.status} ${entry.extractedText || ''}`.toLowerCase().includes(searchQuery.trim().toLowerCase()),
  );

  return (
    <div className="space-y-6">
      
      {/* HEADER BANNER */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 mb-1 uppercase tracking-wide">
            <FolderOpen size={14} /> Document Repository
          </div>
          <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
            Documents &mdash; <span className={activeDept.color}>{activeDept.title}</span>
          </h2>
          <p className="text-sm text-gray-500 font-medium mt-1">
            {unitFullName} ({selectedUnit}) &bull; {selectedYear}
          </p>
        </div>
        <div className={`flex items-center gap-2 px-4 py-2 rounded-lg border text-sm font-bold shadow-sm ${activeDept.bg} ${activeDept.color} ${activeDept.border}`}>
          <ModeIcon size={18} />
          {activeDept.title}
        </div>
      </div>

      {/* MAIN WORKSPACE */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden flex flex-col min-h-[500px]">
        
        {/* TOOLBAR */}
        <div className="flex flex-col sm:flex-row items-center justify-between px-4 py-3 border-b border-gray-200 bg-gray-50/50 gap-3">
          
          {/* Search */}
          <div className="relative w-full sm:w-72">
            <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none">
              <Search size={16} className="text-gray-400" />
            </div>
            <input
              type="text"
              placeholder="Search folders or documents..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 bg-white transition-colors"
            />
          </div>

          {/* Actions */}
          {!isViewer && (
            <div className="grid w-full grid-cols-1 gap-2 sm:w-auto sm:grid-cols-4">
              <input ref={uploadInput} type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,image/*" className="hidden" onChange={event => void uploadDocument(event)} />
              <input value={documentName} onChange={event => setDocumentName(event.target.value)} placeholder="Document / policy name"
                aria-label="Document or policy name" className="min-w-36 rounded-lg border border-gray-300 bg-white px-2 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              <input type="date" value={validUpTo} onChange={event => setValidUpTo(event.target.value)} aria-label="Document valid up to"
                className="rounded-lg border border-gray-300 bg-white px-2 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              <select value={documentStatus} onChange={event => setDocumentStatus(event.target.value)} aria-label="Document validity status"
                className="rounded-lg border border-gray-300 bg-white px-2 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500">
                {['Compliant', 'Active', 'Expiring Soon', 'Expired', 'N/A'].map(status => <option key={status}>{status}</option>)}
              </select>
              <button type="button" disabled={saving} onClick={() => uploadInput.current?.click()}
                className="flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:opacity-50">
                <UploadCloud size={14} /> {saving ? 'Saving…' : 'Upload Document'}
              </button>
            </div>
          )}
        </div>

        <div className="flex-1 p-4">
          {documentError && <p role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{documentError}</p>}
          {loading && <p className="mb-3 text-xs text-gray-500">Loading saved documents…</p>}
          <div className="grid grid-cols-12 gap-4 px-4 py-2 text-xs font-bold text-gray-500 uppercase tracking-wider border-b border-gray-100 mb-2">
            <div className="col-span-6 sm:col-span-5">Name</div>
            <div className="col-span-3 sm:col-span-3 hidden sm:block">Validity</div>
            <div className="col-span-3 sm:col-span-2 text-right sm:text-left">Last Modified</div>
            <div className="col-span-3 sm:col-span-2 text-right">File / Actions</div>
          </div>

          <div className="space-y-1">
            {!loading && filteredDocuments.map(entry => (
              <div key={entry.id} className="grid grid-cols-12 items-center gap-4 rounded-lg border border-transparent px-4 py-3 transition-colors hover:border-gray-200 hover:bg-gray-50">
                <div className="col-span-6 flex min-w-0 items-center gap-3 sm:col-span-5">
                  <div className={`rounded-lg p-2 ${activeDept.bg} ${activeDept.color}`}><FileCheck size={18} /></div>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-gray-800" title={entry.name}>{entry.name}</span>
                    <span className="block truncate text-[10px] text-gray-500" title={entry.fileName}>{entry.fileName}</span>
                  </span>
                </div>
                <div className="col-span-3 hidden text-xs text-gray-600 sm:block">
                  <span className={`font-semibold ${/expired/i.test(entry.status) ? 'text-red-600' : /expiring/i.test(entry.status) ? 'text-amber-600' : 'text-emerald-700'}`}>{entry.status}</span>
                  {entry.validUpTo && <span className="block text-[10px] text-gray-500">Valid to {entry.validUpTo}</span>}
                </div>
                <div className="col-span-3 text-right text-[10px] text-gray-500 sm:col-span-2 sm:text-left">{entry.uploadedAt ? new Date(entry.uploadedAt).toLocaleDateString() : '—'}</div>
                <div className="col-span-3 flex items-center justify-end gap-2 sm:col-span-2">
                  <span className="hidden text-[10px] text-gray-400 md:inline">{(entry.size / (1024 * 1024)).toFixed(2)} MB</span>
                  <button type="button" onClick={() => void downloadDocument(entry)} aria-label={`Download ${entry.name}`} title="Download document" className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"><Download size={16} /></button>
                </div>
              </div>
            ))}
          </div>

          {!loading && filteredDocuments.length === 0 && <div className="mt-8 flex flex-col items-center justify-center rounded-xl border border-dashed border-gray-200 bg-gray-50/50 px-4 py-10">
            <div className="p-3 bg-white rounded-full shadow-sm mb-3">
              <FolderOpen size={24} className="text-gray-400" />
            </div>
            <h3 className="text-sm font-bold text-gray-700 mb-1">{searchQuery ? 'No matching documents' : 'No saved documents yet'}</h3>
            <p className="max-w-md text-center text-xs text-gray-500">Documents and their validity details are saved for {selectedUnit} • {selectedYear}.</p>
          </div>}

        </div>
      </div>

    </div>
  );
};

export default DocumentsModule;
