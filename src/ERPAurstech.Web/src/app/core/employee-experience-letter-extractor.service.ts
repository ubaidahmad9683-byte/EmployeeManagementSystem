import { Injectable } from '@angular/core';

export interface ExtractedExperienceDetails {
  companyName?: string;
  experienceCertificateType?: 'Experience Letter' | 'Relieving Letter';
  designation?: string;
  employmentType?: string;
  location?: string;
  workMode?: string;
  startDate?: string;
  endDate?: string;
  currentlyWorking?: boolean;
  notice?: string;
}

type OcrWorker = Awaited<ReturnType<typeof import('tesseract.js').createWorker>>;

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_PDF_PAGES = 5;
const MAX_IMAGE_PIXELS = 40_000_000;
const MAX_RENDER_DIMENSION = 3000;
const MONTH_NAMES =
  'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const DATE_TOKEN =
  String.raw`(?:\d{4}[/-]\d{1,2}[/-]\d{1,2}|\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{1,2}(?:st|nd|rd|th)?\s+(?:${MONTH_NAMES})[,]?\s+\d{4}|(?:${MONTH_NAMES})\s+\d{1,2}(?:st|nd|rd|th)?[,]?\s+\d{4})`;

@Injectable({ providedIn: 'root' })
export class EmployeeExperienceLetterExtractor {
  async extract(
    file: File,
    onProgress: (message: string) => void = () => undefined,
  ): Promise<ExtractedExperienceDetails> {
    if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
      throw new Error('Choose a letter that is between 1 byte and 10 MB.');
    }

    const extension = file.name.split('.').pop()?.toLowerCase();
    if (extension !== 'pdf' && extension !== 'png' && extension !== 'jpg' && extension !== 'jpeg') {
      throw new Error('Choose a PDF, PNG, or JPEG letter.');
    }

    const result = extension === 'pdf'
      ? await this.readPdf(file, onProgress)
      : { text: await this.readImage(file, onProgress), truncated: false };
    const details = parseExperienceLetterText(result.text);
    return result.truncated
      ? { ...details, notice: `Only the first ${MAX_PDF_PAGES} pages were read.` }
      : details;
  }

  private async readPdf(
    file: File,
    onProgress: (message: string) => void,
  ): Promise<{ text: string; truncated: boolean }> {
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = this.assetUrl('assets/pdfjs/pdf.worker.min.mjs');
    onProgress('Reading PDF text on this device…');

    const loadingTask = pdfjs.getDocument({
      data: await file.arrayBuffer(),
    });
    const pdf = await loadingTask.promise;
    let worker: OcrWorker | null = null;
    const pages: string[] = [];

    try {
      const pageCount = Math.min(pdf.numPages, MAX_PDF_PAGES);
      for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
        const page = await pdf.getPage(pageNumber);
        const content = await page.getTextContent();
        const pageText = content.items
          .map((item) => 'str' in item ? `${item.str}${item.hasEOL ? '\n' : ' '}` : '')
          .join('')
          .trim();

        if (pageText.replace(/\s/g, '').length >= 30) {
          pages.push(pageText);
          continue;
        }

        onProgress(`Reading scanned PDF page ${pageNumber} locally…`);
        worker ??= await this.createOcrWorker(onProgress);
        const initialViewport = page.getViewport({ scale: 1 });
        const scale = Math.min(
          1.5,
          MAX_RENDER_DIMENSION / Math.max(initialViewport.width, initialViewport.height),
        );
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const context = canvas.getContext('2d');
        if (!context) {
          throw new Error('The browser could not prepare the PDF page for reading.');
        }

        try {
          await page.render({ canvas, canvasContext: context, viewport }).promise;
          const result = await worker.recognize(canvas);
          pages.push(result.data.text);
        } finally {
          canvas.width = 0;
          canvas.height = 0;
        }
      }

      return { text: pages.join('\n'), truncated: pdf.numPages > pageCount };
    } finally {
      try {
        if (worker) {
          await worker.terminate();
        }
      } finally {
        await loadingTask.destroy();
      }
    }
  }

  private async readImage(
    file: File,
    onProgress: (message: string) => void,
  ): Promise<string> {
    onProgress('Reading image locally…');
    const image = await createImageBitmap(file);
    if (image.width * image.height > MAX_IMAGE_PIXELS) {
      image.close();
      throw new Error('This image is too large to read safely. Choose a smaller image.');
    }

    const scale = Math.min(
      1.5,
      MAX_RENDER_DIMENSION / Math.max(image.width, image.height),
    );
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(image.width * scale);
    canvas.height = Math.ceil(image.height * scale);
    const context = canvas.getContext('2d');
    if (!context) {
      image.close();
      throw new Error('The browser could not prepare the image for reading.');
    }

    let worker: OcrWorker | null = null;
    try {
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      worker = await this.createOcrWorker(onProgress);
      const result = await worker.recognize(canvas);
      return result.data.text;
    } finally {
      image.close();
      canvas.width = 0;
      canvas.height = 0;
      if (worker) {
        await worker.terminate();
      }
    }
  }

  private async createOcrWorker(
    onProgress: (message: string) => void,
  ): Promise<OcrWorker> {
    const { createWorker } = await import('tesseract.js');
    const assetBase = this.assetUrl('assets/ocr/');
    return createWorker('eng', 1, {
      workerPath: new URL('worker.min.js', assetBase).toString(),
      corePath: assetBase,
      langPath: new URL('lang', assetBase).toString(),
      gzip: true,
      logger: (message) => {
        if (message.status === 'loading language traineddata') {
          onProgress('Loading the local English reading model…');
        } else if (message.status === 'recognizing text') {
          onProgress(`Reading letter locally (${Math.round(message.progress * 100)}%)…`);
        }
      },
    });
  }

  private assetUrl(path: string): string {
    return new URL(path, document.baseURI).toString();
  }
}

export function parseExperienceLetterText(text: string): ExtractedExperienceDetails {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const normalizedText = lines.join(' ');
  const dateRange = new RegExp(
    String.raw`\bfrom\s+(${DATE_TOKEN})\s+(?:to|till|until|through)\s+(${DATE_TOKEN})\b`,
    'i',
  ).exec(normalizedText);
  const startDate = dateRange
    ? parseLetterDate(dateRange[1])
    : findLabeledDate(
        lines,
        /\b(?:date of joining|joining date|joined on|start date|started on|commencement date|effective from|working since|employed since)\b/i,
      );
  const endDate = dateRange
    ? parseLetterDate(dateRange[2])
    : findLabeledDate(
        lines,
        /\b(?:last working date|last working day|relieving date|date of relieving|end date|ended on|released on|separated on)\b/i,
      );
  const rolePhrase =
    /\b(?:working|worked|served|employed)\s+as\s+([^,.;]{2,100}?)(?=\s+(?:at|with|for|in|from|since)\b|[,.;]|$)/i
      .exec(normalizedText)?.[1];
  const companyPhrase =
    /\b(?:working|worked|served|employed)\s+(?:with|at|for|by|in)\s+([A-Z][A-Za-z0-9&.,'’()-]*(?:\s+[A-Z][A-Za-z0-9&.,'’()-]*){0,7})/
      .exec(normalizedText)?.[1];
  const employmentType = extractEmploymentType(normalizedText);
  const workMode = extractWorkMode(normalizedText);
  const currentlyWorking =
    /\bcurrently\s+(?:working|employed|serving)|\bstill\s+employed\b/i.test(normalizedText);
  const experienceCertificateType = /\brelieving\s+(?:letter|certificate)\b/i.test(normalizedText)
    ? 'Relieving Letter'
    : /\bexperience\s+(?:letter|certificate)\b/i.test(normalizedText)
      ? 'Experience Letter'
      : undefined;
  const currentRole = currentlyWorking ? true : endDate ? false : undefined;

  return {
    companyName:
      findLabeledValue(
        lines,
        /^(?:company(?: name)?|employer(?: name)?|organization|organisation)\s*[:\-]\s*(.*)$/i,
      ) ??
      findCompanyHeader(lines) ??
      cleanCandidate(companyPhrase),
    designation:
      findLabeledValue(
        lines,
        /^(?:designation|job title|position|role)\s*[:\-]\s*(.*)$/i,
      ) ?? cleanCandidate(rolePhrase),
    experienceCertificateType,
    employmentType,
    location: findLabeledValue(
      lines,
      /^(?:work location|office location|place of work|location)\s*[:\-]\s*(.*)$/i,
    ),
    workMode,
    startDate,
    endDate,
    currentlyWorking: currentRole,
  };
}

function findLabeledValue(
  lines: string[],
  pattern: RegExp,
): string | undefined {
  for (let index = 0; index < lines.length; index += 1) {
    const match = pattern.exec(lines[index]);
    if (!match) {
      continue;
    }

    const value = cleanCandidate(match[1]);
    if (value) {
      return value;
    }

    const nextLine = cleanCandidate(lines[index + 1]);
    if (nextLine) {
      return nextLine;
    }
  }
  return undefined;
}

function findLabeledDate(lines: string[], labelPattern: RegExp): string | undefined {
  for (let index = 0; index < lines.length; index += 1) {
    if (!labelPattern.test(lines[index])) {
      continue;
    }

    const currentLineDate = findDate(lines[index]);
    if (currentLineDate) {
      return currentLineDate;
    }
    const nextLineDate = findDate(lines[index + 1] ?? '');
    if (nextLineDate) {
      return nextLineDate;
    }
  }
  return undefined;
}

function findDate(text: string): string | undefined {
  const match = new RegExp(DATE_TOKEN, 'i').exec(text);
  return match ? parseLetterDate(match[0]) : undefined;
}

function parseLetterDate(value: string): string | undefined {
  const cleaned = value.replace(/(\d)(st|nd|rd|th)\b/gi, '$1').replace(/,/g, '').trim();
  let year: number;
  let month: number;
  let day: number;

  const isoDate = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(cleaned);
  if (isoDate) {
    year = Number(isoDate[1]);
    month = Number(isoDate[2]);
    day = Number(isoDate[3]);
  } else {
    const numericDate = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/.exec(cleaned);
    if (numericDate) {
      const first = Number(numericDate[1]);
      const second = Number(numericDate[2]);
      year = normalizeYear(Number(numericDate[3]));
      month = first <= 12 && second > 12 ? first : second;
      day = first <= 12 && second > 12 ? second : first;
    } else {
      const monthDate = new RegExp(`^(${MONTH_NAMES})\\s+(\\d{1,2})\\s+(\\d{4})$`, 'i')
        .exec(cleaned);
      const dayDate = new RegExp(`^(\\d{1,2})\\s+(${MONTH_NAMES})\\s+(\\d{4})$`, 'i')
        .exec(cleaned);
      const parsed = monthDate ?? dayDate;
      if (!parsed) {
        return undefined;
      }

      const monthText = monthDate ? parsed[1] : parsed[2];
      const monthNumber = monthNames.indexOf(monthText.slice(0, 3).toLowerCase()) + 1;
      year = Number(parsed[3]);
      month = monthNumber;
      day = Number(monthDate ? parsed[2] : parsed[1]);
    }
  }

  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return undefined;
  }

  return `${year.toString().padStart(4, '0')}-${month.toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`;
}

function normalizeYear(year: number): number {
  if (year >= 100) {
    return year;
  }
  return year >= 70 ? 1900 + year : 2000 + year;
}

function extractEmploymentType(text: string): string | undefined {
  if (/\bpart[\s-]?time\b/i.test(text)) {
    return 'Part-Time';
  }
  if (/\bcontract(?:ual)?\b/i.test(text)) {
    return 'Contract';
  }
  if (/\bintern(?:ship)?\b/i.test(text)) {
    return 'Internship';
  }
  return /\bfull[\s-]?time\b/i.test(text) ? 'Full-Time' : undefined;
}

function extractWorkMode(text: string): string | undefined {
  if (/\bhybrid\b/i.test(text)) {
    return 'Hybrid';
  }
  if (/\bremote\b/i.test(text)) {
    return 'Remote';
  }
  return /\b(?:office|on[\s-]?site)\b/i.test(text) ? 'Office' : undefined;
}

function findCompanyHeader(lines: string[]): string | undefined {
  const companySuffix = /\b(?:incorporated|limited|ltd\.?|pvt\.?|private|corporation|corp\.?|company|technologies|solutions|industries|group|llc)\b/i;
  const excludedHeading = /\b(?:experience|relieving|service|certificate|letter|to whom)\b/i;
  const header = lines.slice(0, 10).find((line) =>
    line.length >= 3 &&
    line.length <= 200 &&
    companySuffix.test(line) &&
    !excludedHeading.test(line),
  );
  return cleanCandidate(header);
}

function cleanCandidate(value: string | undefined): string | undefined {
  const cleaned = value
    ?.replace(/^[\s:—–-]+/, '')
    .replace(/[|,;:\s.]+$/, '')
    .trim();
  if (!cleaned || /^(?:us|our company|our organization)$/i.test(cleaned)) {
    return undefined;
  }
  return cleaned.slice(0, 200);
}

const monthNames = [
  'jan', 'feb', 'mar', 'apr', 'may', 'jun',
  'jul', 'aug', 'sep', 'oct', 'nov', 'dec',
];
