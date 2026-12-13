import { fillLivePath } from "./paths";

export const appealApiPathTemplates = {
  myGradeDetail: "/v2/labs/{labId}/grades/me/detail",
  submissionSource: "/v2/submissions/{submissionId}/source",
  labAppeals: "/v2/labs/{labId}/appeals",
  deductionAppeals: "/v2/deductions/{deductionId}/appeals",
  appeal: "/v2/deductions/{deductionId}/appeals/{appealId}",
  resolution: "/v2/deductions/{deductionId}/appeals/{appealId}/resolution",
  labGrades: "/v2/labs/{labId}/grades",
  studentGrade: "/v2/labs/{labId}/grades/{studentId}",
  gradeAdjustment: "/v2/labs/{labId}/grades/{studentId}/adjustment",
} as const;

export const appealApi = {
  myGradeDetail: (labId: string) => fillLivePath(appealApiPathTemplates.myGradeDetail, { labId }),
  submissionSource: (submissionId: string) =>
    fillLivePath(appealApiPathTemplates.submissionSource, { submissionId }),
  labAppeals: (labId: string) => fillLivePath(appealApiPathTemplates.labAppeals, { labId }),
  deductionAppeals: (deductionId: string) =>
    fillLivePath(appealApiPathTemplates.deductionAppeals, { deductionId }),
  appeal: (deductionId: string, appealId: string) =>
    fillLivePath(appealApiPathTemplates.appeal, { deductionId, appealId }),
  resolution: (deductionId: string, appealId: string) =>
    fillLivePath(appealApiPathTemplates.resolution, { deductionId, appealId }),
  labGrades: (labId: string) => fillLivePath(appealApiPathTemplates.labGrades, { labId }),
  studentGrade: (labId: string, studentId: string) =>
    fillLivePath(appealApiPathTemplates.studentGrade, { labId, studentId }),
  gradeAdjustment: (labId: string, studentId: string) =>
    fillLivePath(appealApiPathTemplates.gradeAdjustment, { labId, studentId }),
} as const;
