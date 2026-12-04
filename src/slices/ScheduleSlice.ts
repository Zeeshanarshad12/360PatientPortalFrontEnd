import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import apiServicesV2 from '@/services/requestHandler';
import SnackbarUtils from '../content/snackbar';

const initialState = {
  appointmentReasons: [],
  appointmentReasonsLoading: false,
  appointmentReasonsError: null,
  providers: [],
  providersLoading: false,
  providersError: null,
  providerTaxonomies: [],
  providerTaxonomiesLoading: false,
  providerTaxonomiesError: null,
  locations: [],
  locationsLoading: false,
  locationsError: null,
  selectedLocation: null,
  providerScheduleInfo: null,
  providerScheduleInfoLoading: false,
  providerScheduleInfoError: null,
  providerScheduleInfoRequestId: null as string | null,
  portalResources: null as any,
  portalResourcesLoading: false,
  portalResourcesError: null as string | null,
  portalResourcesRequestId: null as string | null,
  portalSlots: null as any,
  portalSlotsLoading: false,
  portalSlotsError: null as string | null,
  portalSlotsRequestId: null as string | null,
  createAppointmentLoading: false,
  createAppointmentError: null,
  createdAppointment: null,
  updateAppointmentLoading: false,
  updateAppointmentError: null,
  updatedAppointment: null,
  filteredAppointments: [],
  filteredAppointmentsLoading: false,
  filteredAppointmentsError: null,
  appointmentTypes: [],
  appointmentTypesLoading: false,
  appointmentTypesError: null,
  deleteAppointmentLoading: false,
  deleteAppointmentError: null,
  updateAppointmentStatusLoading: false,
  updateAppointmentStatusError: null
};

export const Searchappointmentreason: any = createAsyncThunk(
  'schedule/searchAppointmentReason',
  async (
    data: {
      searchTerm: string;
      practiceId?: string | number;
      patientOnly?: boolean;
    },
    thunkAPI
  ) => {
    try {
      const res = await apiServicesV2.Searchappointmentreason(
        { ...data, patientOnly: data.patientOnly ?? true },
        'ApiVersion2Req'
      );
      if (res?.status === 200) {
        return res?.data?.result;
      } else {
        return thunkAPI.rejectWithValue(
          res?.data?.message || 'Failed to fetch reasons'
        );
      }
    } catch (error: any) {
      const errorMessage =
        error?.response?.data?.message || error?.message || 'An error occurred';
      SnackbarUtils.error(errorMessage, false);
      return thunkAPI.rejectWithValue(errorMessage);
    }
  }
);

export const GetProvidersbyPracticeID: any = createAsyncThunk(
  'schedule/getProvidersbyPracticeID',
  async (
    data: { practiceId?: string | number; locationId?: string | number },
    thunkAPI
  ) => {
    try {
      const res = await apiServicesV2.GetProvidersbyPracticeID(
        data,
        'ApiVersion2Req'
      );
      if (res?.status === 200) {
        return res?.data?.result;
      } else {
        return thunkAPI.rejectWithValue(
          res?.data?.message || 'Failed to fetch providers'
        );
      }
    } catch (error: any) {
      const errorMessage =
        error?.response?.data?.message || error?.message || 'An error occurred';
      SnackbarUtils.error(errorMessage, false);
      return thunkAPI.rejectWithValue(errorMessage);
    }
  }
);

// Practice-wide provider taxonomies; drive the provider tabs in Step 3.
export const GetProviderTaxonomiesByPracticeId: any = createAsyncThunk(
  'schedule/getProviderTaxonomiesByPracticeId',
  async (
    data: { practiceId?: string | number; locationId?: string | number },
    thunkAPI
  ) => {
    try {
      const res = await apiServicesV2.GetProviderTaxonomiesByPracticeId(
        data,
        'ApiVersion2Req'
      );
      if (res?.status === 200) {
        return res?.data?.result;
      } else {
        return thunkAPI.rejectWithValue(
          res?.data?.message || 'Failed to fetch provider taxonomies'
        );
      }
    } catch (error: any) {
      const errorMessage =
        error?.response?.data?.message || error?.message || 'An error occurred';
      SnackbarUtils.error(errorMessage, false);
      return thunkAPI.rejectWithValue(errorMessage);
    }
  }
);

export const GetPracticeLocationForPatient: any = createAsyncThunk(
  'schedule/getPracticeLocationForPatient',
  async (data: { practiceId?: string | number }, thunkAPI) => {
    try {
      const res = await apiServicesV2.GetPracticeLocationForPatient(
        data,
        'ApiVersion2Req'
      );
      if (res?.status === 200) {
        return res?.data?.result;
      } else {
        return thunkAPI.rejectWithValue(
          res?.data?.message || 'Failed to fetch practice locations'
        );
      }
    } catch (error: any) {
      const errorMessage =
        error?.response?.data?.message || error?.message || 'An error occurred';
      SnackbarUtils.error(errorMessage, false);
      return thunkAPI.rejectWithValue(errorMessage);
    }
  }
);

export const GetProviderLocationScheduleInfo: any = createAsyncThunk(
  'schedule/getProviderLocationScheduleInfo',
  async (
    data: {
      appointmentDurationMinutes?: number;
      providerIds: Array<string | number>;
      locationId?: string | number;
      practiceId?: string | number;
      auth0UserId?: string;
      fromDate?: string;
      toDate?: string;
    },
    thunkAPI
  ) => {
    try {
      const res = await apiServicesV2.GetProviderLocationScheduleInfo(
        data,
        'ApiVersion2Req'
      );
      if (res?.status === 200) {
        return res?.data?.result;
      } else {
        return thunkAPI.rejectWithValue(
          res?.data?.message || 'Failed to fetch provider schedule'
        );
      }
    } catch (error: any) {
      const errorMessage =
        error?.response?.data?.message || error?.message || 'An error occurred';
      SnackbarUtils.error(errorMessage, false);
      return thunkAPI.rejectWithValue(errorMessage);
    }
  }
);

// Call 1: the resources linked to provider + appointment type + location, grouped by kind
// (Physician, Tech, Procedure/Testing, Monitor, Room ...). Backend: PatientPortal.GetPortalSlotResources.
export const GetPortalSlotResources: any = createAsyncThunk(
  'schedule/getPortalSlotResources',
  async (
    data: {
      practiceId: string | number;
      locationId: string | number;
      appointmentTypeId: string | number;
      providerId?: string | number;
      resourceId?: string | number;
    },
    thunkAPI
  ) => {
    try {
      const res = await apiServicesV2.GetPortalSlotResources(
        data,
        'ApiVersion2Req'
      );
      if (res?.status === 200) {
        return res?.data?.result;
      } else {
        return thunkAPI.rejectWithValue(
          res?.data?.message || 'Failed to load resources'
        );
      }
    } catch (error: any) {
      const errorMessage =
        error?.response?.data?.message || error?.message || 'An error occurred';
      SnackbarUtils.error(errorMessage, false);
      return thunkAPI.rejectWithValue(errorMessage);
    }
  }
);

// Call 2: open slots for the resources the patient selected in call 1 (a group left out, or
// without a resourceId, means "Any"). Backend: PatientPortal.GetPortalSlotData + the shared availability engine.
export const FindPortalSlots: any = createAsyncThunk(
  'schedule/findPortalSlots',
  async (
    data: {
      practiceId: string | number;
      locationId: string | number;
      appointmentTypeId: string | number;
      providerId?: string | number;
      resourceId?: string | number;
      picks: Array<{ resourceTypeId: number; resourceId?: number | null }>;
      dateFrom: string; // YYYY-MM-DD
      dateTo: string; // YYYY-MM-DD
      durationMin?: number;
      count?: number;
    },
    thunkAPI
  ) => {
    try {
      const res = await apiServicesV2.FindPortalSlots(data, 'ApiVersion2Req');
      if (res?.status === 200) {
        return res?.data?.result;
      } else {
        return thunkAPI.rejectWithValue(
          res?.data?.message || 'Failed to find available times'
        );
      }
    } catch (error: any) {
      const errorMessage =
        error?.response?.data?.message || error?.message || 'An error occurred';
      SnackbarUtils.error(errorMessage, false);
      return thunkAPI.rejectWithValue(errorMessage);
    }
  }
);

export const CreatePatientAppointment: any = createAsyncThunk(
  'schedule/createPatientAppointment',
  async (data: Record<string, any>, thunkAPI) => {
    try {
      const res = await apiServicesV2.CreatePatientAppointment(
        data,
        'ApiVersion2Req'
      );
      if (res?.status === 200) {
        return res?.data?.result;
      } else {
        return thunkAPI.rejectWithValue(
          res?.data?.message || 'Failed to create appointment'
        );
      }
    } catch (error: any) {
      const errorMessage =
        error?.response?.data?.message || error?.message || 'An error occurred';
      SnackbarUtils.error(errorMessage, false);
      return thunkAPI.rejectWithValue(errorMessage);
    }
  }
);

// New booking with the resources the patient picked: the server re-checks the time, books it on the
// resources the search assigned to it (an "Any" group becomes a real resource) and refuses a time that
// is no longer open. Fills the same createdAppointment state as the older call.
export const BookPortalAppointment: any = createAsyncThunk(
  'schedule/bookPortalAppointment',
  async (data: Record<string, any>, thunkAPI) => {
    try {
      const res = await apiServicesV2.BookPortalAppointment(
        data,
        'ApiVersion2Req'
      );
      const result = res?.data?.result;
      if (res?.status === 200 && result?.success) {
        return result;
      }
      const message =
        result?.problems?.[0]?.problemText ||
        result?.errorCode ||
        res?.data?.message ||
        'Failed to book the appointment';
      SnackbarUtils.error(message, false);
      return thunkAPI.rejectWithValue(message);
    } catch (error: any) {
      const status = error?.response?.status;
      const errorMessage =
        status === 409
          ? 'That time was just taken. Please choose another time.'
          : error?.response?.data?.message ||
            error?.message ||
            'An error occurred';
      SnackbarUtils.error(errorMessage, false);
      return thunkAPI.rejectWithValue(errorMessage);
    }
  }
);

export const UpdatePatientAppointment: any = createAsyncThunk(
  'schedule/updatePatientAppointment',
  async (data: Record<string, any>, thunkAPI) => {
    try {
      const res = await apiServicesV2.UpdatePatientAppointment(
        data,
        'ApiVersion2Req'
      );
      if (res?.status === 200) {
        return res?.data?.result;
      } else {
        return thunkAPI.rejectWithValue(
          res?.data?.message || 'Failed to reschedule appointment'
        );
      }
    } catch (error: any) {
      const errorMessage =
        error?.response?.data?.message || error?.message || 'An error occurred';
      SnackbarUtils.error(errorMessage, false);
      return thunkAPI.rejectWithValue(errorMessage);
    }
  }
);

export const FilterAppointments: any = createAsyncThunk(
  'schedule/filterAppointments',
  async (data: Record<string, any>, thunkAPI) => {
    try {
      const res = await apiServicesV2.FilterAppointments(data, 'ApiVersion2Req');
      if (res?.status === 200) {
        return res?.data?.result?.appointmentScreenResults || [];
      } else {
        return thunkAPI.rejectWithValue(
          res?.data?.message || 'Failed to fetch appointments'
        );
      }
    } catch (error: any) {
      const errorMessage =
        error?.response?.data?.message || error?.message || 'An error occurred';
      SnackbarUtils.error(errorMessage, false);
      return thunkAPI.rejectWithValue(errorMessage);
    }
  }
);

export const GetAllAppointmentType: any = createAsyncThunk(
  'schedule/getAllAppointmentType',
  async (data: { PracticeId?: string | number }, thunkAPI) => {
    try {
      const res = await apiServicesV2.GetAllAppointmentType(
        {
          PracticeId: data.PracticeId,
          orderColumn: 'text',
          orderDirection: 'asc',
          pageNum: 1,
          pageSize: 1000
        },
        'ApiVersion2Req'
      );
      if (res?.status === 200) {
        const result = res?.data?.result;
        return Array.isArray(result)
          ? result
          : result?.appointmentTypes ||
              result?.items ||
              result?.data ||
              result?.list ||
              [];
      } else {
        return thunkAPI.rejectWithValue(
          res?.data?.message || 'Failed to fetch appointment types'
        );
      }
    } catch (error: any) {
      const errorMessage =
        error?.response?.data?.message || error?.message || 'An error occurred';
      SnackbarUtils.error(errorMessage, false);
      return thunkAPI.rejectWithValue(errorMessage);
    }
  }
);

export const DeleteAppointmentById: any = createAsyncThunk(
  'schedule/deleteAppointmentById',
  async (
    data: { appointmentId: string | number; series?: boolean },
    thunkAPI
  ) => {
    try {
      const res = await apiServicesV2.DeleteAppointmentById(
        { appointmentId: data.appointmentId, series: data.series ?? false },
        'ApiVersion2Req'
      );
      if (res?.status === 200) {
        return res?.data?.result;
      } else {
        return thunkAPI.rejectWithValue(
          res?.data?.message || 'Failed to cancel appointment'
        );
      }
    } catch (error: any) {
      const errorMessage =
        error?.response?.data?.message || error?.message || 'An error occurred';
      SnackbarUtils.error(errorMessage, false);
      return thunkAPI.rejectWithValue(errorMessage);
    }
  }
);

// Bug 432545: cancelling from the Patient Portal must update the
// appointment's Status field instead of soft-deleting the record
// (DeleteAppointmentById flips IsDeleted, which loses the audit trail).
// DeleteAppointmentById is left in place since it may still be used
// elsewhere.
export const UpdateExistingAppointmentStatus: any = createAsyncThunk(
  'schedule/updateExistingAppointmentStatus',
  async (
    data: {
      appointmentId: string | number;
      statusId: number;
      statusName: string;
      practiceId: string | number;
      updatedBy: string;
    },
    thunkAPI
  ) => {
    try {
      const res = await apiServicesV2.UpdateExistingAppointmentStatus(
        data,
        'ApiVersion2Req'
      );
      if (res?.status === 200) {
        return res?.data?.result;
      } else {
        return thunkAPI.rejectWithValue(
          res?.data?.message || 'Failed to cancel appointment'
        );
      }
    } catch (error: any) {
      const errorMessage =
        error?.response?.data?.message || error?.message || 'An error occurred';
      SnackbarUtils.error(errorMessage, false);
      return thunkAPI.rejectWithValue(errorMessage);
    }
  }
);

const scheduleSlice = createSlice({
  name: 'schedule',
  initialState,
  reducers: {
    clearAppointmentReasons: (state) => {
      state.appointmentReasons = [];
      state.appointmentReasonsError = null;
    },
    resetAppointmentReasonsError: (state) => {
      state.appointmentReasonsError = null;
    },
    resetDeleteAppointmentError: (state) => {
      state.deleteAppointmentError = null;
    },
    resetUpdateAppointmentStatusError: (state) => {
      state.updateAppointmentStatusError = null;
    },
    setSelectedLocation: (state, action) => {
      state.selectedLocation = action.payload;
    }
  },
  extraReducers: (builder) => {
    builder
      .addCase(Searchappointmentreason.pending, (state) => {
        state.appointmentReasonsLoading = true;
        state.appointmentReasonsError = null;
      })
      .addCase(Searchappointmentreason.fulfilled, (state, action) => {
        state.appointmentReasonsLoading = false;
        state.appointmentReasons = action.payload || [];
      })
      .addCase(Searchappointmentreason.rejected, (state, action) => {
        state.appointmentReasonsLoading = false;
        state.appointmentReasonsError = action.payload as string;
      })
      .addCase(GetProvidersbyPracticeID.pending, (state) => {
        state.providersLoading = true;
        state.providersError = null;
      })
      .addCase(GetProvidersbyPracticeID.fulfilled, (state, action) => {
        state.providersLoading = false;
        state.providers = action.payload || [];
      })
      .addCase(GetProvidersbyPracticeID.rejected, (state, action) => {
        state.providersLoading = false;
        state.providersError = action.payload as string;
      })
      .addCase(GetProviderTaxonomiesByPracticeId.pending, (state) => {
        state.providerTaxonomiesLoading = true;
        state.providerTaxonomiesError = null;
      })
      .addCase(GetProviderTaxonomiesByPracticeId.fulfilled, (state, action) => {
        state.providerTaxonomiesLoading = false;
        state.providerTaxonomies = Array.isArray(action.payload)
          ? action.payload
          : [];
      })
      .addCase(GetProviderTaxonomiesByPracticeId.rejected, (state, action) => {
        state.providerTaxonomiesLoading = false;
        state.providerTaxonomiesError = action.payload as string;
      })
      .addCase(GetPracticeLocationForPatient.pending, (state) => {
        state.locationsLoading = true;
        state.locationsError = null;
      })
      .addCase(GetPracticeLocationForPatient.fulfilled, (state, action) => {
        state.locationsLoading = false;
        state.locations = action.payload || [];
      })
      .addCase(GetPracticeLocationForPatient.rejected, (state, action) => {
        state.locationsLoading = false;
        state.locationsError = action.payload as string;
      })
      // Step 4 refetches per week; only the latest request may update state,
      // so a slow response for a week the user already left is ignored.
      .addCase(GetProviderLocationScheduleInfo.pending, (state, action) => {
        state.providerScheduleInfoRequestId = action.meta.requestId;
        state.providerScheduleInfoLoading = true;
        state.providerScheduleInfoError = null;
      })
      .addCase(GetProviderLocationScheduleInfo.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.providerScheduleInfoRequestId) return;
        state.providerScheduleInfoLoading = false;
        state.providerScheduleInfo = action.payload || null;
      })
      .addCase(GetProviderLocationScheduleInfo.rejected, (state, action) => {
        if (action.meta.requestId !== state.providerScheduleInfoRequestId) return;
        state.providerScheduleInfoLoading = false;
        state.providerScheduleInfoError = action.payload as string;
      })
      // Resource-aware slot search: the latest request of each call wins.
      .addCase(GetPortalSlotResources.pending, (state, action) => {
        state.portalResourcesRequestId = action.meta.requestId;
        state.portalResourcesLoading = true;
        state.portalResourcesError = null;
        state.portalResources = null;
        state.portalSlots = null;
      })
      .addCase(GetPortalSlotResources.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.portalResourcesRequestId) return;
        state.portalResourcesLoading = false;
        state.portalResources = action.payload || null;
      })
      .addCase(GetPortalSlotResources.rejected, (state, action) => {
        if (action.meta.requestId !== state.portalResourcesRequestId) return;
        state.portalResourcesLoading = false;
        state.portalResourcesError = action.payload as string;
      })
      .addCase(FindPortalSlots.pending, (state, action) => {
        state.portalSlotsRequestId = action.meta.requestId;
        state.portalSlotsLoading = true;
        state.portalSlotsError = null;
      })
      .addCase(FindPortalSlots.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.portalSlotsRequestId) return;
        state.portalSlotsLoading = false;
        state.portalSlots = action.payload || null;
      })
      .addCase(FindPortalSlots.rejected, (state, action) => {
        if (action.meta.requestId !== state.portalSlotsRequestId) return;
        state.portalSlotsLoading = false;
        state.portalSlotsError = action.payload as string;
      })
      .addCase(CreatePatientAppointment.pending, (state) => {
        state.createAppointmentLoading = true;
        state.createAppointmentError = null;
        state.createdAppointment = null;
      })
      .addCase(CreatePatientAppointment.fulfilled, (state, action) => {
        state.createAppointmentLoading = false;
        state.createdAppointment = action.payload || null;
      })
      .addCase(CreatePatientAppointment.rejected, (state, action) => {
        state.createAppointmentLoading = false;
        state.createAppointmentError = action.payload as string;
      })
      .addCase(BookPortalAppointment.pending, (state) => {
        state.createAppointmentLoading = true;
        state.createAppointmentError = null;
        state.createdAppointment = null;
      })
      .addCase(BookPortalAppointment.fulfilled, (state, action) => {
        state.createAppointmentLoading = false;
        state.createdAppointment = action.payload || null;
      })
      .addCase(BookPortalAppointment.rejected, (state, action) => {
        state.createAppointmentLoading = false;
        state.createAppointmentError = action.payload as string;
      })
      .addCase(UpdatePatientAppointment.pending, (state) => {
        state.updateAppointmentLoading = true;
        state.updateAppointmentError = null;
        state.updatedAppointment = null;
      })
      .addCase(UpdatePatientAppointment.fulfilled, (state, action) => {
        state.updateAppointmentLoading = false;
        state.updatedAppointment = action.payload || null;
      })
      .addCase(UpdatePatientAppointment.rejected, (state, action) => {
        state.updateAppointmentLoading = false;
        state.updateAppointmentError = action.payload as string;
      })
      .addCase(FilterAppointments.pending, (state) => {
        state.filteredAppointmentsLoading = true;
        state.filteredAppointmentsError = null;
      })
      .addCase(FilterAppointments.fulfilled, (state, action) => {
        state.filteredAppointmentsLoading = false;
        state.filteredAppointments = action.payload || [];
      })
      .addCase(FilterAppointments.rejected, (state, action) => {
        state.filteredAppointmentsLoading = false;
        state.filteredAppointmentsError = action.payload as string;
      })
      .addCase(GetAllAppointmentType.pending, (state) => {
        state.appointmentTypesLoading = true;
        state.appointmentTypesError = null;
      })
      .addCase(GetAllAppointmentType.fulfilled, (state, action) => {
        state.appointmentTypesLoading = false;
        state.appointmentTypes = action.payload || [];
      })
      .addCase(GetAllAppointmentType.rejected, (state, action) => {
        state.appointmentTypesLoading = false;
        state.appointmentTypesError = action.payload as string;
      })
      .addCase(DeleteAppointmentById.pending, (state) => {
        state.deleteAppointmentLoading = true;
        state.deleteAppointmentError = null;
      })
      .addCase(DeleteAppointmentById.fulfilled, (state) => {
        state.deleteAppointmentLoading = false;
      })
      .addCase(DeleteAppointmentById.rejected, (state, action) => {
        state.deleteAppointmentLoading = false;
        state.deleteAppointmentError = action.payload as string;
      })
      .addCase(UpdateExistingAppointmentStatus.pending, (state) => {
        state.updateAppointmentStatusLoading = true;
        state.updateAppointmentStatusError = null;
      })
      .addCase(UpdateExistingAppointmentStatus.fulfilled, (state) => {
        state.updateAppointmentStatusLoading = false;
      })
      .addCase(UpdateExistingAppointmentStatus.rejected, (state, action) => {
        state.updateAppointmentStatusLoading = false;
        state.updateAppointmentStatusError = action.payload as string;
      });
  }
});

export const {
  clearAppointmentReasons,
  resetAppointmentReasonsError,
  resetDeleteAppointmentError,
  resetUpdateAppointmentStatusError,
  setSelectedLocation
} = scheduleSlice.actions;
export default scheduleSlice.reducer;
