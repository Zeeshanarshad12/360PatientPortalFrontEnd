import { get, getWithoutToken, post, postWithoutToken, put, del, instance } from './HttpProvider';
import featureConstants from './features-constants';
import { SERVICE_URLSV2 } from './ServiceUrl';
import { getPatientId } from '../utils/functions';

const ClearCahce = (data) =>
  get(
    SERVICE_URLSV2.ClearCahce,
    {},
    {
      feature: featureConstants.static
    }
  );
const GetGeneralLookup = (data) =>
  get(
    SERVICE_URLSV2.GeneralLookup + `?types=${data}`,
    {},
    {
      feature: featureConstants.static
    }
  );
const GetPatientByEmail = (data, flag) =>
  get(
    SERVICE_URLSV2.GetPatientByEmail + `?Email=${data}`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );
const GetPatientDetailsById = (data, flag) =>
  get(
    `${SERVICE_URLSV2.GetPatientDetailsById}?&PatientId=${data?.PatientId}&PracticeId=${data?.PracticeId}`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );
const GetPatientEncounterDetails = (data, flag) =>
  get(
    `${SERVICE_URLSV2.GetPatientEncounterDetails}?&PatientId=${data?.PatientId}&PracticeId=${data?.PracticeId}&dateflag=${data?.dateflag}&datefrom=${data?.datefrom}&dateto=${data?.dateto}`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );
const GetPatientCCDADetail = (data) =>
  get(
    `${SERVICE_URLSV2.DownloadDocument}?&encounterId=${data?.encounterID}&humanReadable=${data?.humanReadable}`,
    {},
    {
      feature: featureConstants.static
    }
  );
const GetPatientCCDADetailCCDF = (data) =>
  get(
    `${SERVICE_URLSV2.DownloadDocument}?&encounterId=${data?.encounterID}&humanReadable=${data?.humanReadable}`,
    {},
    {
      feature: featureConstants.static
    }
  );
const GetServerTime = (data, flag) =>
  get(
    `${SERVICE_URLSV2.GetServerTime}`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );
const GetPatientCCDAActivityLog = (data, flag) =>
  get(
    `${SERVICE_URLSV2.GetPatientCCDAActivityLog}?PatientId=${data?.PatientId}&Activity=${data?.Activity}&Daterange=${data?.Daterange}`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );

const InsertActivityLog = (data, flag) =>
  post(SERVICE_URLSV2.InsertActivityLog, data, {
    feature: featureConstants.static,
    ApiVersion2Req: flag
  });

const CreateAuthorizedUser = (data) =>
  post(SERVICE_URLSV2.CreateAuthorizedUser, data, {
    feature: featureConstants.static
  });

const ShareDocument = (data) =>
  get(
    `${SERVICE_URLSV2.Share}?&encounterId=${data?.EncounterId}&emailAddress=${data?.PatientEmail}&message=${data?.message}&isSecure=${data?.includeCCD}`,
    {},
    {
      feature: featureConstants.static
    }
  );

const GetPatientAuthorizedUser = (data, flag) =>
  get(
    `${SERVICE_URLSV2.GetPatientAuthorizedUser}?&PatientId=${data?.PatientId}&PracticeId=${data?.PracticeId}`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );

const GetPatientUserRequestByCode = (data) =>
  getWithoutToken(
    `${SERVICE_URLSV2.GetPatientUserRequestByCode}?&code=${data}`,
    {},
    {
      feature: featureConstants.static
    }
  );

const GenerateOtp = (data) =>
  getWithoutToken(
    `${SERVICE_URLSV2.GenerateOtp}?&code=${data?.Code}&email=${data?.Email}`,
    {},
    {
      feature: featureConstants.static
    }
  );

const UpdatePatientAuthorizedUserAccess = (data, flag) =>
  post(SERVICE_URLSV2.UpdatePatientAuthorizedUserAccess, data, {
    feature: featureConstants.static,
    ApiVersion2Req: flag
  });

const AddPatientUser = (data) =>
  postWithoutToken(SERVICE_URLSV2.AddPatientUser, data, {
    feature: featureConstants.static
  });
const AddExistingUser = (data) =>
  postWithoutToken(SERVICE_URLSV2.AddExistingUser, data, {
    feature: featureConstants.static
  });
const GetToken = (data) =>
  getWithoutToken(
    `${SERVICE_URLSV2.GetToken}?&username=${encodeURIComponent(
      data?.username
    )}&password=${encodeURIComponent(data?.password)}`,
    {},
    {
      feature: featureConstants.static
    }
  );

// The endpoint is [Authorize]d (Auth0PatientApp scheme), so the token being exchanged must also
// be sent as the Bearer header - postWithoutToken would send none and get a 401.
const AuthenticateUserWithToken = (data) =>
  instance.post(SERVICE_URLSV2.AuthenticateUserWithToken, data, {
    headers: { Authorization: `Bearer ${data?.JwtToken}` }
  });

const GetSharingModulesData = (data, flag) =>
  get(
    `${SERVICE_URLSV2.GetSharingModulesData}?PatientId=${data}`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );

const UpdateSharingModulesData = (data, flag) =>
  get(
    `${SERVICE_URLSV2.UpdateSharingModulesData}?Data=${data}`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );

const saveConsentForm = (data, flag) =>
  post(SERVICE_URLSV2.SaveConsentForm, data, {
    feature: featureConstants.static,
    ApiVersion2Req: flag
  });

const GetConsentFormData = (data, flag) =>
  get(
    `${SERVICE_URLSV2.GetConsentFormData}?PatientId=${data}`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );

const GetConsentFormContent = (data, flag) =>
  get(
    `${SERVICE_URLSV2.GetConsentFormContent}?&PatientId=${data?.PatientId}&FormID=${data?.FormID}`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );

const GetPatientActiveMedications = (data, flag) =>
  get(
    `${SERVICE_URLSV2.GetPatientActiveMedications}?&PatientId=${data?.PatientId}&PracticeId=${data?.PracticeId}`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );

const GetPatientAllergies = (data, flag) =>
  get(
    `${SERVICE_URLSV2.GetPatientAllergies}?&PatientId=${data?.PatientId}&PracticeId=${data?.PracticeId}`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );

const getpatientvitals = (data, flag) =>
  get(
    `${SERVICE_URLSV2.GetPatientVitals}?&PatientId=${data?.PatientId}&PracticeId=${data?.PracticeId}`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );

const getpatientproblems = (data, flag) =>
  get(
    `${SERVICE_URLSV2.GetPatientProblems}?&PatientId=${data?.PatientId}&PracticeId=${data?.PracticeId}`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );

const getpatientappointments = (data, flag) =>
  get(
    `${SERVICE_URLSV2.GetPatientAppointments}?&PatientId=${data?.PatientId}&PracticeId=${data?.PracticeId}`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );

const getunsignedlabordertestbypatientid = (data, flag) =>
  get(
    `${SERVICE_URLSV2.GetUnsignedLaborderTestByPatientId}?&PatientId=${data?.PatientId}&PracticeId=${data?.PracticeId}`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );

const getdashboardconfigurations = (data, flag) =>
  get(
    `${SERVICE_URLSV2.GetDashboardConfigurations}?&Email=${data?.Email}`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );

const saveDashboardConfiguration = (data, flag) =>
  post(SERVICE_URLSV2.SaveDashboardConfiguration, data, {
    feature: featureConstants.static,
    ApiVersion2Req: flag
  });

const getAllDocumentTypes = (data, flag) =>
  post(SERVICE_URLSV2.getAllDocumentTypes, data, {
    feature: featureConstants.static,
    ApiVersion2Req: flag
  });

const getAllSelectedDocuments = (data, flag) =>
  post(SERVICE_URLSV2.getAllSelectedDocuments, data, {
    feature: featureConstants.static,
    ApiVersion2Req: flag
  });

const getPatientDocumentInfo = (data, flag) =>
  get(
    `${SERVICE_URLSV2.getPatientDocumentInfo}?&DocumentId=${data?.id}`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );

const getDownloadPatientDocument = (data, flag) =>
  get(
    `${SERVICE_URLSV2.getDownloadPatientDocument}?&fileName=${data?.documentUri}`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    },
    { feature: featureConstants.static, ApiVersion2Req: flag },
    { responseType: 'blob' }
  );

const generateResetPasswordOtp = (data, flag) =>
  getWithoutToken(
    `${SERVICE_URLSV2.generateResetPasswordOtp}?&Email=${data}`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );

const generateCodeResetPassword = (data, flag) =>
  getWithoutToken(
    `${SERVICE_URLSV2.generateCodeResetPassword}?&Email=${data}`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );

const resetPatientPassword = (data, flag) =>
  postWithoutToken(SERVICE_URLSV2.resetPatientPassword, data, {
    feature: featureConstants.static,
    ApiVersion2Req: flag
  });

const resetAuth0PatientPassword = (data, flag) =>
  postWithoutToken(SERVICE_URLSV2.resetAuth0PatientPassword, data, {
    feature: featureConstants.static,
    ApiVersion2Req: flag
  });

const UploadPatientDocument = (data, practiceId) =>
  post(
    `${SERVICE_URLSV2.UploadPatientDocuments}?practiceId=${practiceId}`,
    data,
    {
      feature: featureConstants.static,
      ApiVersion2Req: 'ApiVersion2Req'
    }
  );

const AddDocument = (data) =>
  post(SERVICE_URLSV2.AddDocument, data, {
    feature: featureConstants.static,
    ApiVersion2Req: 'ApiVersion2Req'
  });

const GetListOfDocumentType = (data) =>
  post(SERVICE_URLSV2.GetListOfDocumentType, data, {
    feature: featureConstants.static,
    EmrReq: true
  });
const GetPatientProviders = (data, flag) =>
  get(
    `${SERVICE_URLSV2.GetPatientProviders}?PracticeId=${data.practiceId}`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );

const GetCommunications = (data, flag) => {
  const body = {
    status: data.status,
    practiceId: data.practiceId,
    patientId: data.patientId,
    pageNum: data.pageNum,
    pageSize: data.pageSize,
    orderColumn: data.orderColumn,
    orderDirection: data.orderDirection,
    isExport: data.isExport ?? false
  };
  return post(SERVICE_URLSV2.GetCommunications, body, {
    feature: featureConstants.static,
    ApiVersion2Req: flag
  });
};

const GetAllComments = (data, flag) => {
  const url = `${SERVICE_URLSV2.GetAllComments}?CommunicationID=${data.patientCommunicationId}`;
  return get(
    url,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );
};

const AddUpdateCommunication = (data, flag) =>
  post(`${SERVICE_URLSV2.AddUpdateCommunication}`, data, {
    feature: featureConstants.static,
    ApiVersion2Req: flag
  });

const AddCommunicationComment = (data, flag) =>
  post(`${SERVICE_URLSV2.AddCommunicationComment}`, data, {
    feature: featureConstants.static,
    ApiVersion2Req: flag
  });

const GetFamilyRelations = (flag) => {
  return post(
    `${SERVICE_URLSV2.GetFamilyRelations}`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );
};

const GetIntakeFormSections = (flag) => {
  return get(
    `${SERVICE_URLSV2.GetIntakeFormSections}`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );
};

const GetIntakeFormSectionData = (data, flag) => {
  return post(`${SERVICE_URLSV2.GetIntakeFormSectionData}`, data, {
    feature: featureConstants.static,
    ApiVersion2Req: flag
  });
};

const SaveMedicalHistory = (data, flag) => {
  return post(`${SERVICE_URLSV2.SaveMedicalHistory}`, data, {
    feature: featureConstants.static,
    ApiVersion2Req: flag
  });
};

const SaveSurgicalHistory = (data, flag) => {
  return post(`${SERVICE_URLSV2.SaveSurgicalHistory}`, data, {
    feature: featureConstants.static,
    ApiVersion2Req: flag
  });
};

const SaveFamilyHistory = (data, flag) => {
  return post(`${SERVICE_URLSV2.SaveFamilyHistory}`, data, {
    feature: featureConstants.static,
    ApiVersion2Req: flag
  });
};

const SaveSmokingStatus = (data, flag) => {
  return post(`${SERVICE_URLSV2.SaveSmokingStatus}`, data, {
    feature: featureConstants.static,
    ApiVersion2Req: flag
  });
};
const SaveSocialStatus = (data, flag) => {
  return post(`${SERVICE_URLSV2.SaveSocialStatus}`, data, {
    feature: featureConstants.static,
    ApiVersion2Req: flag
  });
};

/*----------------------Appointment---------------------*/
const Searchappointmentreason = (data, flag) =>
  get(
    SERVICE_URLSV2.searchappointmentreason +
      `?SearchReason=${data.searchTerm ? encodeURIComponent(data.searchTerm) : 'null'}&practiceId=${encodeURIComponent(
        data.practiceId ?? ''
      )}&PatientOnly=${encodeURIComponent(data.patientOnly ?? true)}`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );

const GetProvidersbyPracticeID = (data, flag) =>
  get(
    `${SERVICE_URLSV2.GetProvidersbyPracticeID}?PracticeId=${data.practiceId}${
      data.locationId != null ? `&locationId=${data.locationId}` : ''
    }`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );

const GetProviderTaxonomiesByPracticeId = (data, flag) =>
  get(
    `${SERVICE_URLSV2.GetProviderTaxonomiesByPracticeId}?practiceId=${data.practiceId}${
      data.locationId != null ? `&locationId=${data.locationId}` : ''
    }`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );

const GetPracticeLocationForPatient = (data, flag) =>
  get(
    `${SERVICE_URLSV2.GetPracticeLocationForPatient}?PracticeId=${data.practiceId}`,
    {},
    {
      feature: featureConstants.static,
      ApiVersion2Req: flag
    }
  );

const GetProviderLocationScheduleInfo = (data, flag) =>
  post(`${SERVICE_URLSV2.GetProviderLocationScheduleInfo}`, data, {
    feature: featureConstants.static,
    ApiVersion2Req: flag
  });

const GetPortalSlotResources = (data, flag) =>
  post(SERVICE_URLSV2.GetPortalSlotResources, data, {
    feature: featureConstants.static,
    ApiVersion2Req: flag
  });

const BookPortalAppointment = (data, flag) =>
  post(SERVICE_URLSV2.BookPortalAppointment, data, {
    feature: featureConstants.static,
    ApiVersion2Req: flag
  });

const FindPortalSlots = (data, flag) =>
  post(SERVICE_URLSV2.FindPortalSlots, data, {
    feature: featureConstants.static,
    ApiVersion2Req: flag
  });

const CreatePatientAppointment = (data, flag) =>
  post(SERVICE_URLSV2.CreatePatientAppointment, data, {
    feature: featureConstants.static,
    ApiVersion2Req: flag
  });

const UpdatePatientAppointment = (data, flag) =>
  put(SERVICE_URLSV2.UpdatePatientAppointment, data, {
    feature: featureConstants.static,
    ApiVersion2Req: flag
  });

const FilterAppointments = (data, flag) =>
  post(SERVICE_URLSV2.FilterAppointments, data, {
    feature: featureConstants.static,
    ApiVersion2Req: flag
  });

const GetAllAppointmentType = (data, flag) =>
  post(SERVICE_URLSV2.GetAllAppointmentType, data, {
    feature: featureConstants.static,
    ApiVersion2Req: flag
  });

const DeleteAppointmentById = (data, flag) =>
  del(SERVICE_URLSV2.DeleteAppointmentById, data, {
    feature: featureConstants.static,
    ApiVersion2Req: flag
  });

const UpdateExistingAppointmentStatus = (data, flag) =>
  put(SERVICE_URLSV2.UpdateExistingAppointmentStatus, data, {
    feature: featureConstants.static,
    ApiVersion2Req: flag
  });

// Smart Intake — PatientPortalController (api/v2), so the v2 instance like the other patientportal/* calls.
// The backend checks the link token belongs to the signed-in portal user.
const SmartIntakeGetForm = (data) =>
  post(SERVICE_URLSV2.SmartIntakeGetForm, data, { feature: featureConstants.static, ApiVersion2Req: true });

const SmartIntakeSubmitSection = (data) =>
  post(SERVICE_URLSV2.SmartIntakeSubmitSection, data, { feature: featureConstants.static, ApiVersion2Req: true });

const SmartIntakeSignConsent = (data) =>
  post(SERVICE_URLSV2.SmartIntakeSignConsent, data, { feature: featureConstants.static, ApiVersion2Req: true });

const SmartIntakeGetIntakeLink = (data) =>
  post(SERVICE_URLSV2.SmartIntakeGetIntakeLink, data, { feature: featureConstants.static, ApiVersion2Req: true });

const SmartIntakeSearchDrugs = (data) =>
  post(SERVICE_URLSV2.SmartIntakeSearchDrugs, data, { feature: featureConstants.static, ApiVersion2Req: true });

const SmartIntakeSearchPayers = (data) =>
  post(SERVICE_URLSV2.SmartIntakeSearchPayers, data, { feature: featureConstants.static, ApiVersion2Req: true });

// ZIP -> city/state (the EHR's ZipState lookup) for the Demographics address fields.
const SmartIntakeConsentTagValues = (data) =>
  post(SERVICE_URLSV2.SmartIntakeConsentTagValues, data, { feature: featureConstants.static, ApiVersion2Req: true });

// multipart/form-data: Token, ConsentFormId, Title, SignedAt, File (the signed PDF).
const SmartIntakeFileConsent = (data) =>
  post(SERVICE_URLSV2.SmartIntakeFileConsent, data, { feature: featureConstants.static, ApiVersion2Req: true });

const SmartIntakeSearchZip = (zipCode) =>
  get(`${SERVICE_URLSV2.SmartIntakeSearchZip}?zipCode=${encodeURIComponent(zipCode)}`, {}, { feature: featureConstants.static, ApiVersion2Req: true });


const apiServicesV2 = {
  GetGeneralLookup,
  ClearCahce,
  GetPatientByEmail,
  GetPatientDetailsById,
  GetPatientEncounterDetails,
  GetPatientCCDADetail,
  GetPatientCCDADetailCCDF,
  GetServerTime,
  GetPatientCCDAActivityLog,
  InsertActivityLog,
  CreateAuthorizedUser,
  ShareDocument,
  GetPatientAuthorizedUser,
  UpdatePatientAuthorizedUserAccess,
  GetPatientUserRequestByCode,
  GenerateOtp,
  AddPatientUser,
  AddExistingUser,
  GetToken,
  AuthenticateUserWithToken,
  GetSharingModulesData,
  UpdateSharingModulesData,
  saveConsentForm,
  GetConsentFormData,
  GetConsentFormContent,
  GetPatientActiveMedications,
  GetPatientAllergies,
  getpatientvitals,
  getpatientproblems,
  getpatientappointments,
  getunsignedlabordertestbypatientid,
  getdashboardconfigurations,
  saveDashboardConfiguration,
  getAllDocumentTypes,
  getAllSelectedDocuments,
  getPatientDocumentInfo,
  getDownloadPatientDocument,
  generateResetPasswordOtp,
  resetPatientPassword,
  generateCodeResetPassword,
  resetAuth0PatientPassword,
  UploadPatientDocument,
  AddDocument,
  GetListOfDocumentType,
  GetCommunications,
  GetAllComments,
  AddUpdateCommunication,
  AddCommunicationComment,
  GetPatientProviders,
  GetIntakeFormSections,
  GetIntakeFormSectionData,
  SaveMedicalHistory,
  SaveSurgicalHistory,
  SaveFamilyHistory,
  SaveSmokingStatus,
  SaveSocialStatus,
  GetFamilyRelations,
  Searchappointmentreason,
  GetProvidersbyPracticeID,
  GetProviderTaxonomiesByPracticeId,
  GetPracticeLocationForPatient,
  GetProviderLocationScheduleInfo,
  GetPortalSlotResources,
  FindPortalSlots,
  BookPortalAppointment,
  CreatePatientAppointment,
  UpdatePatientAppointment,
  FilterAppointments,
  GetAllAppointmentType,
  DeleteAppointmentById,
  UpdateExistingAppointmentStatus,
  SmartIntakeGetForm,
  SmartIntakeSubmitSection,
  SmartIntakeSignConsent,
  SmartIntakeGetIntakeLink,
  SmartIntakeSearchDrugs,
  SmartIntakeSearchPayers,
  SmartIntakeSearchZip,
  SmartIntakeConsentTagValues,
  SmartIntakeFileConsent
};

export default apiServicesV2;
