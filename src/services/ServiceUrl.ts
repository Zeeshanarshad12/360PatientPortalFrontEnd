export const SERVICE_URLSV2 = {
  // service URL's version 2 Dot Net Backend (API End-Points related to Patient Portal)
  GeneralLookup: 'generallookup/getgenerallookups',
  ClearCahce: 'permissions/clearusersessioncache',
  GetServerTime: 'dashboard/getservertime',
  CreateAuthorizedUser: 'patientuser/authorizepatientuserrequest',
  GetPatientUserRequestByCode: 'patientuser/getpatientuserrequestbycode',
  GenerateOtp: 'patientuser/generateotp',
  AddPatientUser: 'patientuser/addpatientuser',
  AddExistingUser: 'patientuser/addexistinguser',
  GetToken: 'patientuser/gettoken',
  AuthenticateUserWithToken: 'patientuser/authenticateuserwithtoken',
  DownloadDocument: 'ccda/download',
  Share: '/ccda/share',
  GetPatientByEmail: 'patientportal/getpatientbyemail',
  GetPatientDetailsById: 'patientportal/getpatientdetailsbyid',
  GetPatientEncounterDetails: 'patientportal/getpatientencounterdetails', //Also used for Dashboard  Widget TimelineWidget
  GetPatientCCDAActivityLog: 'patientportal/getpatientccdaactivitylog',
  InsertActivityLog: 'patientportal/insertactivitylog',
  GetPatientAuthorizedUser: 'patientportal/getpatientauthorizeduser',
  UpdatePatientAuthorizedUserAccess:
    'patientportal/updatepatientauthorizeduseraccess',
  GetSharingModulesData: 'patientportal/getsharingmodulesdata',
  UpdateSharingModulesData: 'patientportal/updatesharingmodulesdata',
  SaveConsentForm: 'patientportal/SubmitConsentForm',
  GetConsentFormData: 'patientportal/GetConsentFormData',
  GetConsentFormContent: 'patientportal/getcontent',
  GetPatientActiveMedications: 'patientportal/GetCurrentMedicationsWidget',
  GetPatientAllergies: 'patientportal/GetAllergiesWidget',
  GetPatientVitals: 'patientportal/GetMyVitalsWidget',
  GetPatientProblems: 'patientportal/GetMyHealthConditionsWidget',
  GetPatientAppointments: 'patientportal/GetUpcomingAppointmentsWidget',
  GetUnsignedLaborderTestByPatientId: 'patientportal/GetLabResultsWidget',
  GetDashboardConfigurations: 'patientportal/getdashboardconfigurations',
  SaveDashboardConfiguration: 'patientportal/savedashboardwidgetconfigurations',
  getAllDocumentTypes: 'patientportal/getalldocumenttype',
  getAllSelectedDocuments: 'patientportal/getallunsigneddocument',
  getPatientDocumentInfo: 'patientportal/getpatientdocument',
  getDownloadPatientDocument: 'patientportal/downloadpatientdocument',
  generateResetPasswordOtp: 'patientportal/generateresetpasswordotp',
  resetPatientPassword: 'patientportal/resetpatientpassword',
  resetAuth0PatientPassword: 'patientportal/resetAuth0PatientPassword',
  generateCodeResetPassword: 'patientportal/generateCodeResetPassword',
  UploadPatientDocuments: 'patientportal/uploaddocuments',
  AddDocument: 'patientportal/addpatientsdocument',
  GetListOfDocumentType: 'patientdocument/listofdocumenttype',
  GetCommunications: 'patientportal/getcommunicationswithpatientid',
  AddUpdateCommunication: 'patientportal/AddUpdateCommunicationFromPatient',
  AddCommunicationComment: 'patientportal/AddCommunicationComments',
  GetAllComments: 'patientportal/GetAllCommentsWithPatientCommunication',
  GetPatientProviders: 'patientportal/GetPatientProviders',
  GetIntakeFormSections: 'patientportal/getintakeformsection',
  GetIntakeFormSectionData: 'patientportal/getintakeformsectiondata',
  SaveMedicalHistory: 'patientportal/savemedicalhistory',
  SaveSurgicalHistory: 'patientportal/savesurgicalhistory',
  SaveFamilyHistory: 'patientportal/savefamilyhistory',
  SaveSmokingStatus: 'patientportal/savesmokingstatus',
  SaveSocialStatus: 'patientportal/SaveSocialStatus',
  GetFamilyRelations: 'patientportal/getfamilyrelation',
  searchappointmentreason: 'patientportal/searchappointmentreason',
  GetProvidersbyPracticeID: 'patientportal/GetProvidersbyPracticeID',
  GetProviderTaxonomiesByPracticeId:
    'patientportal/getprovidertaxonomiesbypracticeid',
  GetPracticeLocationForPatient:'patientportal/GetPracticeLocationForPatient',
  // Returns the schedule plus backend-computed availableSlots/providerBusyTimes.
  GetProviderLocationScheduleInfo:
    'patientportal/getproviderlocationscheduleinfoportal',
  // Resource-aware slot search, two calls (portal-only backend procedures):
  //   1) the resources linked to provider + appointment type + location (Physician, Tech, Procedure, Monitor, Room ...)
  //   2) the open slots for the resources the patient selected
  GetPortalSlotResources: 'patientportal/GetPortalSlotResources',
  FindPortalSlots: 'patientportal/FindPortalSlots',
  BookPortalAppointment: 'patientportal/BookPortalAppointment',
  CreatePatientAppointment: 'patientportal/CreatePatientAppointment',
  UpdatePatientAppointment: 'patientportal/UpdatePatientAppointment',
  FilterAppointments: 'patientportal/filterappointment',
  GetAllAppointmentType: 'patientportal/GetAllAppointmentType',
  DeleteAppointmentById: 'patientportal/DeleteAppointmentById',
  UpdateExistingAppointmentStatus: 'patientportal/updateexistingappointmentstatus',
  // Smart Intake (PatientPortalController, api/v2 like the other patientportal/* calls).
  // Signed-in portal user + the link token from /patientportal/intake/[token].
  SmartIntakeGetForm: 'patientportal/GetForm',
  SmartIntakeSubmitSection: 'patientportal/SubmitSection',
  SmartIntakeSignConsent: 'patientportal/SignConsent',
  SmartIntakeGetIntakeLink: 'patientportal/GetIntakeLink',
  SmartIntakeSearchDrugs: 'patientportal/SearchDrugs',
  SmartIntakeSearchPayers: 'patientportal/SearchPayers',
  SmartIntakeGetConsent: 'patientportal/GetIntakeConsent',
  SmartIntakeSearchZip: 'patientportal/SearchZip',
  // The visit's consent-form tag values (dbo.ConsentFormTags) for Input<Tag> blanks, and filing a signed consent's PDF
  // (document type, signing date and replacing an earlier copy decided by the server) - for a portal sign-in or an intake link.
  SmartIntakeConsentTagValues: 'patientportal/GetIntakeConsentTagValues',
  SmartIntakeFileConsent: 'patientportal/FileIntakeConsent'
};

// One-time-code (passwordless) sign-in. Anonymous, POST-body only, served from the newest API
// version (base URL in otpLoginService). See src/services/otpLoginService.ts for the contract.
export const SERVICE_URLS_OTP_LOGIN = {
  Start: 'patientportal/loginotp/start',
  Send: 'patientportal/loginotp/send',
  Verify: 'patientportal/loginotp/verify',
  // Patient not registered on the portal, opening a Smart Intake link (token in the POST body).
  IntakeStart: 'patientportal/loginotp/intake/start',
  IntakeVerify: 'patientportal/loginotp/intake/verify'
};