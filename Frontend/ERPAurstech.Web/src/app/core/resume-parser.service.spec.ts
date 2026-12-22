import { parseResumeText, ResumeParserService } from './resume-parser.service';

describe('parseResumeText', () => {
  it('extracts common employee application fields from resume text', () => {
    const details = parseResumeText(`
      Alex Employee
      Email: alex.employee@example.test
      Phone: +91 9876543210
      Date of Birth: 12-05-1994
      Gender: Male
      Address: 12 Main Road, Pune
      Qualification: MCA
      Experience
      Current salary: 500000
      Expected salary: 700000
      Interested in HR and Operations
      Preferred location Mumbai
    `);

    expect(details.fullName).toBe('Alex Employee');
    expect(details.email).toBe('alex.employee@example.test');
    expect(details.contactNumber).toBe('+919876543210');
    expect(details.dateOfBirth).toBe('1994-05-12');
    expect(details.gender).toBe('Male');
    expect(details.address).toContain('12 Main Road');
    expect(details.qualification).toBe('MCA');
    expect(details.experienceType).toBe('Experience');
    expect(details.interestedIn).toEqual(expect.arrayContaining(['HR', 'Operations']));
  });
});

describe('ResumeParserService', () => {
  it('keeps legacy Word resumes uploadable and tells applicants to enter details manually', async () => {
    const file = new File(['legacy Word document'], 'resume.doc');

    await expect(new ResumeParserService().parse(file)).resolves.toMatchObject({
      manualEntryRequired: true,
      notice: expect.stringContaining('cannot be read automatically'),
    });
  });
});
