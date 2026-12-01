export interface UnitInfo {
  code: string;
  fullName: string;
  address: string;
  processes: string[];
}

const DEFAULT_FACTORY_PROCESSES = ['Weaving', 'Spinning', 'Dyeing', 'Washing', 'Printing', 'Cutting', 'Sewing', 'Pressing (Iron)', 'Finishing'];

export const UNIT_DIRECTORY: Record<string, UnitInfo> = {
  'EKWL': {
    code: 'EKWL',
    fullName: 'Epyllion Knitwears Ltd.',
    address: 'Plot: I/6, I/8, I/10, I/12, Road: 06, Section: 7, Mirpur I/A | Dhaka-1216 | Bangladesh.',
    processes: DEFAULT_FACTORY_PROCESSES
  },
  'DKL': {
    code: 'DKL',
    fullName: 'Dekko Knitwears Ltd.',
    address: 'Plot: I/5, I/7, I/9, I/11, I/13, Road: 06, Section: 7, Mirpur I/A | Dhaka-1216 | Bangladesh.',
    processes: DEFAULT_FACTORY_PROCESSES
  },
  'DDL': {
    code: 'DDL',
    fullName: 'Dazzling Dresses Ltd.',
    address: 'Plot # 51/52, Shah Kabir Mazar Road | Dashinkhan | Uttara | Dhaka-1230 | Bangladesh.',
    processes: DEFAULT_FACTORY_PROCESSES
  },
  'EKWL-HW': {
    code: 'EKWL-HW',
    fullName: 'Epyllion Knitwears Ltd. (HW)',
    address: 'Madanpur, Bandar | Narayanganj-1411 | Bangladesh.',
    processes: DEFAULT_FACTORY_PROCESSES
  },
  'ESL': {
    code: 'ESL',
    fullName: 'Epyllion Style Ltd.',
    address: 'Bahadurpur, Bhawal, Mirzapur | Gazipur-1703 | Bangladesh.',
    processes: DEFAULT_FACTORY_PROCESSES
  },
  'ESL-Extention': {
    code: 'ESL-Extention',
    fullName: 'Epyllion Style Ltd. (Extention)',
    address: 'Jangaliapara (Bangla bazar), Vawal Mirzapur | Gazipur Sadar | Gazipur-1703 | Bangladesh.',
    processes: DEFAULT_FACTORY_PROCESSES
  },
  'EFL': {
    code: 'EFL',
    fullName: 'Epyllion Fabrics Ltd.',
    address: 'Jangaliapara (Bangla bazar), Vawal Mirzapur | Gazipur Sadar | Gazipur-1703 | Bangladesh.',
    processes: DEFAULT_FACTORY_PROCESSES
  },
  'EKL': {
    code: 'EKL',
    fullName: 'Epyllion Knitex Ltd.',
    address: 'Jangaliapara (Bangla bazar), Vawal Mirzapur | Gazipur Sadar | Gazipur-1703 | Bangladesh.',
    processes: DEFAULT_FACTORY_PROCESSES
  },
  'EPL': {
    code: 'EPL',
    fullName: 'Epyllion Limited.',
    address: 'Kutubpur, Katchpur, Sonargaon | Narayanganj-1440 | Bangladesh.',
    processes: DEFAULT_FACTORY_PROCESSES
  },
  'EWL': {
    code: 'EWL',
    fullName: 'Epyllion Washing Ltd.',
    address: 'Jangaliapara (Bangla bazar), Vawal Mirzapur | Gazipur Sadar | Gazipur-1703 | Bangladesh.',
    processes: DEFAULT_FACTORY_PROCESSES
  }
};
