import { parseExperienceLetterText } from './employee-experience-letter-extractor.service';

describe('parseExperienceLetterText', () => {
  it('extracts labeled role details and an Indian-format employment date range', () => {
    const details = parseExperienceLetterText(`
      Acme Technologies Ltd
      EXPERIENCE LETTER
      Company Name: Acme Technologies Ltd
      Designation: Software Engineer
      Employment Type: Full-Time
      Work Location: Pune
      Work Mode: Hybrid
      Employed from 01/06/2020 to 31/05/2024.
    `);

    expect(details).toEqual({
      companyName: 'Acme Technologies Ltd',
      experienceCertificateType: 'Experience Letter',
      designation: 'Software Engineer',
      employmentType: 'Full-Time',
      location: 'Pune',
      workMode: 'Hybrid',
      startDate: '2020-06-01',
      endDate: '2024-05-31',
      currentlyWorking: false,
    });
  });

  it('reads named dates from a relieving letter without guessing an issue date', () => {
    const details = parseExperienceLetterText(`
      RELIEVING LETTER
      Company: Northwind Pvt Ltd
      Job Title: Project Manager
      Date of Joining: 1 January 2020
      Last Working Date: 31st December 2021
      Letter issued on 5 January 2022
    `);

    expect(details.companyName).toBe('Northwind Pvt Ltd');
    expect(details.experienceCertificateType).toBe('Relieving Letter');
    expect(details.designation).toBe('Project Manager');
    expect(details.startDate).toBe('2020-01-01');
    expect(details.endDate).toBe('2021-12-31');
  });
});
