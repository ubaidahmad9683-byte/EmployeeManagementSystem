import { Injectable } from '@angular/core';

export interface ParsedResumeDetails {
  fullName?: string;
  dateOfBirth?: string;
  gender?: 'Male' | 'Female' | 'Other';
  email?: string;
  contactNumber?: string;
  address?: string;
  qualification?: string;
  experienceType?: 'Fresher' | 'Experience';
  preferredLocation?: string;
  interestedIn?: string[];
  recentSalary?: number;
  expectedSalary?: number;
  notice?: string;
  manualEntryRequired?: boolean;
}

@Injectable({ providedIn: 'root' })
export class ResumeParserService {
  async parse(file: File, onProgress: (message: string) => void = () => undefined): Promise<ParsedResumeDetails> {
    if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
      throw new Error('Choose a resume between 1 byte and 10 MB.');
    }

    const extension = file.name.split('.').pop()?.toLowerCase();
    if (extension === 'doc') {
      return {
        manualEntryRequired: true,
        notice: 'This legacy Word document will be uploaded, but its contents cannot be read automatically. Please fill in the form manually.',
      };
    }

    if (extension === 'docx') {
      onProgress('Reading Word resume locally…');
      const mammoth = await import('mammoth');
      const extracted = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
      const result = parseResumeText(extracted.value);
      if (extracted.messages.length > 0) {
        result.notice = 'Some document content could not be read.';
      }
      return result;
    }

    if (extension !== 'pdf') {
      throw new Error('Choose a PDF, DOC, or DOCX resume.');
    }

    onProgress('Reading resume PDF locally…');
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('assets/pdfjs/pdf.worker.min.mjs', document.baseURI).toString();
    const loadingTask = pdfjs.getDocument({ data: await file.arrayBuffer() });

    try {
      const pdf = await loadingTask.promise;
      const parts: string[] = [];
      const pageCount = Math.min(pdf.numPages, 5);
      for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
        const page = await pdf.getPage(pageNumber);
        const content = await page.getTextContent();
        parts.push(content.items
          .map(item => 'str' in item ? `${item.str}${item.hasEOL ? '\n' : ' '}` : '')
          .join('')
          .trim());
      }

      const text = parts.join('\n').replace(/[ \t]+\n/g, '\n');
      const result = parseResumeText(text);
      if (pdf.numPages > pageCount) {
        result.notice = `Only the first ${pageCount} pages were read.`;
      }
      return result;
    } finally {
      await loadingTask.destroy();
    }
  }
}

export function parseResumeText(text: string): ParsedResumeDetails {
  const normalized = text.replace(/\r/g, '').replace(/[ \t]+/g, ' ').trim();
  const lines = normalized
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean);

  const email = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.exec(normalized)?.[0];
  const phone = /(?:\+\d{1,3}[ -]?)?(?:\(?\d{2,5}\)?[ -]?\d{5,12})/.exec(normalized)?.[0];
  const name = findName(lines);
  const dateOfBirth = findDateOfBirth(normalized);
  const gender = findGender(normalized);
  const qualification = findQualification(normalized);
  const experienceType = /\bfresher\b/i.test(normalized) ? 'Fresher' : 'Experience';
  const address = findAddress(lines);
  const preferredLocation = findLocation(normalized);
  const interestedIn = findInterests(normalized);
  const salary = findSalary(normalized);

  return {
    fullName: name,
    dateOfBirth,
    gender,
    email,
    contactNumber: phone?.replace(/[^\d+]/g, ''),
    address,
    qualification,
    experienceType,
    preferredLocation,
    interestedIn,
    recentSalary: salary.recent,
    expectedSalary: salary.expected,
  };
}

function findName(lines: string[]): string | undefined {
  const ignore = /^(resume|curriculum vitae|cv|career objective|profile|summary|name)\b/i;
  for (const line of lines.slice(0, 12)) {
    const cleaned = line.replace(/^name\s*:?\s*/i, '').trim();
    if (!ignore.test(cleaned) &&
        /^[A-Za-z][A-Za-z .'’-]{2,59}$/.test(cleaned) &&
        !/@|\d/.test(cleaned)) {
      return cleaned;
    }
  }
  return undefined;
}

function findDateOfBirth(text: string): string | undefined {
  const match = /(?:date of birth|dob|birth date)\s*:?\s*(\d{1,2}[/-]\d{1,2}[/-]\d{4}|\d{4}[/-]\d{1,2}[/-]\d{1,2})/i.exec(text);
  if (!match) return undefined;
  const value = match[1];
  const parts = value.split(/[/-]/);
  if (parts.length !== 3) return undefined;
  if (parts[0].length === 4) {
    return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
  }
  return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
}

function findGender(text: string): 'Male' | 'Female' | 'Other' | undefined {
  if (/\bgender\s*:?\s*(?:male|m)\b/i.test(text) || /\b(?:he|his)\b/i.test(text)) return 'Male';
  if (/\bgender\s*:?\s*(?:female|f)\b/i.test(text) || /\b(?:she|her)\b/i.test(text)) return 'Female';
  if (/\bgender\s*:?\s*(?:other|non-binary)\b/i.test(text)) return 'Other';
  return undefined;
}

function findQualification(text: string): string | undefined {
  const labeled = /(?:education|qualification)\s*:?\s*([A-Z][A-Za-z0-9+.#&() /-]{1,80})/i.exec(text)?.[1];
  if (labeled) return labeled.trim();
  return /\b(?:B\.?Tech|B\.?E\.?|M\.?Tech|M\.?CA|B\.?CA|MBA|BSc|MSc|Diploma)\b/i.exec(text)?.[0];
}

function findAddress(lines: string[]): string | undefined {
  for (const line of lines) {
    if (/address|location|current address/i.test(line)) {
      const value = line.replace(/^(?:current\s+)?address\s*:?\s*/i, '')
        .replace(/^location\s*:?\s*/i, '')
        .trim();
      if (value.length >= 3) return value;
    }
  }
  return undefined;
}

function findLocation(text: string): string | undefined {
  const known = ['Mumbai', 'Pune', 'Delhi', 'Bangalore', 'Chennai', 'Hyderabad', 'Ahmedabad', 'Kolkata', 'Any Location'];
  return known.find(location =>
    new RegExp(`\\b${location.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text),
  );
}

function findInterests(text: string): string[] {
  const map: Array<[string, RegExp]> = [
    ['Office Administration', /\b(?:administration|office admin)\b/i],
    ['Accounts', /\b(?:accounts?|accounting|finance)\b/i],
    ['HR', /\b(?:human resources|hr)\b/i],
    ['Operations', /\boperations?\b/i],
    ['Sales', /\bsales?\b/i],
    ['Marketing', /\bmarketing\b/i],
    ['Customer Service', /\bcustomer service\b|\bcustomer support\b/i],
    ['Security', /\bsecurity\b/i],
    ['Housekeeping', /\bhousekeeping\b/i],
    ['Technical', /\b(?:technical|software|developer|engineer|it)\b/i],
    ['Healthcare', /\b(?:healthcare|medical|hospital|nursing)\b/i],
  ];
  return map.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
}

function findSalary(text: string): { recent?: number; expected?: number } {
  const lakh = (value: string) => {
    const number = Number(value.replace(/,/g, '').replace(/[^\d.]/g, ''));
    return text.toLowerCase().includes('lakh') ? Math.round(number * 100000) : number;
  };
  const recent = /(?:recent|current|present|last)\s*(?:salary|ctc)\s*:?\s*([0-9,.]+(?:\s*(?:lakh|lacs?|k))?)/i.exec(text)?.[1];
  const expected = /(?:expected|expectation)\s*(?:salary|ctc)\s*:?\s*([0-9,.]+(?:\s*(?:lakh|lacs?|k))?)/i.exec(text)?.[1];
  return {
    recent: recent ? lakh(recent) : undefined,
    expected: expected ? lakh(expected) : undefined,
  };
}
