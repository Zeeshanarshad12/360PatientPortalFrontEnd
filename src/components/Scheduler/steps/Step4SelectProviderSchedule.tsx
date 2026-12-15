import React, { useEffect, useMemo, useState } from 'react';
import {
  Box,
  Button,
  Typography,
  IconButton,
  Grid,
  Stack,
  Chip,
  Avatar,
  CircularProgress,
  Alert
} from '@mui/material';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import CalendarTodayIcon from '@mui/icons-material/CalendarToday';
import { useDispatch, useSelector } from '@/store/index';
import { GetPortalSlotResources, FindPortalSlots } from '@/slices/ScheduleSlice';
import { AppointmentData } from '../types';
import moment from 'moment';
import { useCurrentPatient } from '@/contexts/CurrentPatientContext';
import StepLayout from './StepLayout';

interface Step4Props {
  onNext: (data: AppointmentData) => void;
  onBack: () => void;
  currentData?: AppointmentData;
}

// Bug 432588 (Issue 2): the old code only ever generated 14 days of dates
// total, which blocked "Next" after ~2 weeks out. There's no real
// business/product rule in this codebase for a max advance-booking window,
// so this is a generous stand-in (~1 year) rather than a verified limit —
// confirm with backend/product whether an actual cap should replace it.
const MAX_WEEKS_AHEAD = 52;

interface AvailableSlot {
  dateStr: string; // YYYY-MM-DD, as sent in strStartDate
  dayName: string; // e.g. "Tue", from the API's dateText
  time: string; // hh:mm A, the API's startTime
  startMs: number; // only for ordering / back-to-back checks
  endMs: number;
}

// Slots come from the backend's resource-aware search (FindPortalSlots): serviceDate is the
// day and startTime/endTime are the local wall-clock times at the slot's location ("HH:mm:ss"),
// shown exactly as sent (no time-zone conversion). They are read as UTC only so they compare
// consistently with each other and with "now" read the same plain way below.
const toAvailableSlot = (slot: any): AvailableSlot | null => {
  const day = typeof slot?.serviceDate === 'string' ? slot.serviceDate.slice(0, 10) : '';
  if (!day || !slot?.startTime || !slot?.endTime) return null;
  const start = moment.utc(`${day}T${slot.startTime}`, 'YYYY-MM-DDTHH:mm:ss');
  const end = moment.utc(`${day}T${slot.endTime}`, 'YYYY-MM-DDTHH:mm:ss');
  if (!start.isValid() || !end.isValid() || !end.isAfter(start)) return null;
  return {
    dateStr: day,
    dayName: start.format('ddd'),
    time: start.format('hh:mm A'),
    startMs: start.valueOf(),
    endMs: end.valueOf()
  };
};

// "" = "Any" resource of that kind.
type ResourceSelection = Record<number, number | ''>;
// No resource is chosen by the patient (stable reference so effects don't re-run).
const NO_RESOURCE_CHOICE: ResourceSelection = {};

const getInitials = (name?: string) =>
  (name || '')
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .join('');

const Step4SelectProviderSchedule: React.FC<Step4Props> = ({
  onNext,
  onBack,
  currentData
}) => {
  const dispatch = useDispatch();
  const [selectedDate, setSelectedDate] = useState(currentData?.date || '');
  const [selectedTime, setSelectedTime] = useState(currentData?.time || '');
  const [currentWeekStart, setCurrentWeekStart] = useState(0);
  const [showFullSchedule, setShowFullSchedule] = useState(false);
  // Chosen back in Step2 alongside the reason for visit; this step only
  // reads it (for the duration math below) and displays it read-only.
  const selectedAppointmentType = currentData?.appointmentType || null;

  const {
    selectedLocation,
    portalResources,
    portalResourcesLoading,
    portalResourcesError,
    portalSlots,
    portalSlotsLoading,
    portalSlotsError
  } = useSelector((state: any) => state.schedule);
  // What the patient picked per resource kind ("" / missing = Any).
  // The patient picks only the slot for the chosen provider: every other required resource is searched as "Any" and the engine
  // takes a free one, so no resource choice is shown. (Backend still accepts picks if a choice is ever offered.)
  const selection = NO_RESOURCE_CHOICE;
  const location = selectedLocation || currentData?.facility;
  const provider = currentData?.provider;
  const providerId = provider?.providerId;
  // Step 3 lists resources, but slot finding is sent the PROVIDER of the chosen resource: the server picks that provider's resource that fits
  // the appointment type, and the same provider books the visit.

  const { practiceId } = useCurrentPatient();

  const appointmentTypeId = selectedAppointmentType?.id;
  const appointmentDurationMinutes = selectedAppointmentType?.slotDuration || 0;

  // Call 1: bring the resources linked to this provider + appointment type + location
  // (Tech, Procedure/Testing, Monitor, Room ...). The patient picks one per kind or leaves "Any".
  useEffect(() => {
    if (providerId && location?.id && appointmentTypeId && practiceId) {
      dispatch(
        GetPortalSlotResources({
          practiceId: Number(practiceId),
          locationId: Number(location.id),
          appointmentTypeId: Number(appointmentTypeId),
          providerId: providerId ? Number(providerId) : undefined
        }) as any
      );
    }
  }, [providerId, location?.id, appointmentTypeId, practiceId, dispatch]);

  // The provider's own resource is fixed; every other group is the patient's choice.
  const resourceGroups: any[] = useMemo(
    () =>
      (portalResources?.groups || []).filter(
        (group: any) => !group.isProviderResource
      ),
    [portalResources]
  );
  const resourcesReady =
    !!portalResources && !portalResourcesLoading && !portalResourcesError;
  // The provider has no scheduling resource here, so nothing can be booked with them.
  const providerHasNoResource =
    resourcesReady && (portalResources?.groups || []).length === 0;

  // Call 2: bring the slots for the selected resources. Fetched one week at a time:
  // Monday through Sunday of the week shown. Opening the step loads the current week;
  // the < / > arrows (currentWeekStart) load the previous/next week, and changing a
  // resource searches again.
  useEffect(() => {
    if (
      !resourcesReady ||
      providerHasNoResource ||
      !providerId ||
      !location?.id ||
      !appointmentTypeId ||
      !practiceId
    )
      return;
    const weekStart = moment().add(currentWeekStart, 'weeks').startOf('isoWeek');
    const weekEnd = weekStart.clone().endOf('isoWeek');
    dispatch(
      FindPortalSlots({
        practiceId: Number(practiceId),
        locationId: Number(location.id),
        appointmentTypeId: Number(appointmentTypeId),
        providerId: providerId ? Number(providerId) : undefined,
        picks: resourceGroups.map((group: any) => ({
          resourceTypeId: group.resourceTypeId,
          resourceId: selection[group.resourceTypeId] || null
        })),
        dateFrom: weekStart.format('YYYY-MM-DD'),
        dateTo: weekEnd.format('YYYY-MM-DD'),
        durationMin: appointmentDurationMinutes || undefined,
        count: 100
      }) as any
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    resourcesReady,
    providerHasNoResource,
    selection,
    currentWeekStart,
    providerId,
    location?.id,
    appointmentTypeId,
    practiceId,
    appointmentDurationMinutes,
    dispatch
  ]);

  const slotsLoading = portalResourcesLoading || portalSlotsLoading;
  const slotsError = portalResourcesError || portalSlotsError;

  // The backend already applies the resources' blocks, breaks, holidays, existing appointments
  // and daily limits, and only returns start times where the appointment's *full duration* fits
  // with every selected resource free at once.
  const parsedSlots: AvailableSlot[] = useMemo(
    () =>
      (portalSlots?.slots || [])
        .map(toAvailableSlot)
        .filter((slot: AvailableSlot | null): slot is AvailableSlot => !!slot)
        .sort((a: AvailableSlot, b: AvailableSlot) => a.startMs - b.startMs),
    [portalSlots]
  );

  const slotsByDate = useMemo(() => {
    const slots = parsedSlots;

    // Drop duplicate starts so each slot is counted once.
    const unique = slots.filter(
      (slot, i) => i === 0 || slot.startMs !== slots[i - 1].startMs
    );

    const durationMs = (selectedAppointmentType?.slotDuration || 0) * 60000;
    // Bugs 432983 / 432987: never offer past dates, or times earlier today
    // that have already started. "Now" is the device's own date/time, read
    // the same plain way as the slot's strStartDate (no time-zone math).
    const nowMs = moment.utc(moment().format('YYYY-MM-DDTHH:mm:ss')).valueOf();
    const map: Record<string, string[]> = {};
    unique.forEach((slot, i) => {
      if (slot.startMs < nowMs) return;
      // Extend through back-to-back free slots until the duration is covered.
      let freeUntil = slot.endMs;
      for (
        let j = i + 1;
        j < unique.length &&
        freeUntil - slot.startMs < durationMs &&
        unique[j].startMs === freeUntil;
        j++
      ) {
        freeUntil = unique[j].endMs;
      }
      if (freeUntil - slot.startMs < durationMs) return;
      (map[slot.dateStr] = map[slot.dateStr] || []).push(slot.time);
    });
    return map;
  }, [parsedSlots, selectedAppointmentType]);

  // "More" opens the week view, whose arrows reach later weeks. Offer it
  // whenever the provider can be booked here at all — even if this week's
  // days have all passed, next week can still have times.
  const canShowMore = resourcesReady && !providerHasNoResource;

  // Bug 432588 (Issue 1): weeks follow a real Monday-Sunday boundary. Only
  // days that actually have bookable times are shown as columns — e.g. if
  // the provider isn't available Monday, the week starts at Tuesday.
  const weekMonday = useMemo(
    () => moment().add(currentWeekStart, 'weeks').startOf('isoWeek'),
    [currentWeekStart]
  );

  const weekDates = useMemo(() => {
    const from = weekMonday.format('YYYY-MM-DD');
    const to = weekMonday.clone().endOf('isoWeek').format('YYYY-MM-DD');
    return Object.keys(slotsByDate)
      .filter((dateStr) => dateStr >= from && dateStr <= to)
      .sort();
  }, [weekMonday, slotsByDate]);

  // Column heading day name, as the API words it in dateText ("Tue, ...").
  const dayNameByDate = useMemo(() => {
    const map: Record<string, string> = {};
    parsedSlots.forEach((slot) => {
      if (!map[slot.dateStr]) map[slot.dateStr] = slot.dayName;
    });
    return map;
  }, [parsedSlots]);

  const maxWeeks = MAX_WEEKS_AHEAD;

  const todayStr = moment().format('YYYY-MM-DD');

  // Today's row and the week view both show every available time for the
  // day; the buttons wrap and the step scrolls.
  const todayTimes = useMemo(
    () => slotsByDate[todayStr] || [],
    [slotsByDate, todayStr]
  );

  const weekTimesByDate = useMemo(() => {
    const map: Record<string, string[]> = {};
    weekDates.forEach((dateStr) => {
      map[dateStr] = slotsByDate[dateStr] || [];
    });
    return map;
  }, [weekDates, slotsByDate]);

  const handleSelectSlot = (dateStr: string, time: string) => {
    setSelectedDate(dateStr);
    setSelectedTime(time);
  };

  const handleNext = () => {
    if (!selectedDate || !selectedTime) {
      alert('Please complete all fields');
      return;
    }
    onNext({
      ...currentData,
      facility: location,
      date: selectedDate,
      time: selectedTime,
      resourcePicks: resourceGroups.map((group: any) => ({
        resourceTypeId: group.resourceTypeId,
        resourceId: selection[group.resourceTypeId] || null
      })),
      slotDurationMinutes:
        selectedAppointmentType?.slotDuration ??
        portalSlots?.durationMin ??
        undefined
    });
  };

  const summaryItems = [
    location?.name,
    currentData?.reasonForVisit?.appReason,
    selectedAppointmentType?.text &&
      `${selectedAppointmentType.text}${
        selectedAppointmentType.slotDuration
          ? ` (${selectedAppointmentType.slotDuration} minutes)`
          : ''
      }`,
    provider?.providerFullName
  ].filter((item): item is string => !!item);

  const formatDate = (dateStr: string) => moment(dateStr).format('D');
  const formatDayOfWeek = (dateStr: string) =>
    (dayNameByDate[dateStr] || moment(dateStr).format('ddd')).toUpperCase();

  return (
    <StepLayout
      footer={
        <>
          <Button variant="outlined" onClick={onBack}>
            Back
          </Button>
          <Button
            variant="contained"
            onClick={handleNext}
            sx={{ ml: 'auto' }}
            disabled={!selectedDate || !selectedTime}
          >
            Continue
          </Button>
        </>
      }
    >
      <Typography variant="h6" fontWeight="bold" sx={{ mb: 1 }}>
        Choose Date & Time
      </Typography>

      {/* Bug 432970: everything chosen so far on one line, in the order
          Location | Reason for Visit | Appointment Type (Duration) | Provider.
          Wraps between items (never mid-item) on narrow screens. */}
      {summaryItems.length > 0 && (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            columnGap: 1,
            rowGap: 0.5,
            mb: 1,
            color: 'text.secondary'
          }}
        >
          {summaryItems.map((item, index) => (
            <React.Fragment key={index}>
              {index > 0 && (
                <Typography variant="body2" aria-hidden>
                  |
                </Typography>
              )}
              <Typography variant="body2" sx={{ minWidth: 0 }}>
                {item}
              </Typography>
            </React.Fragment>
          ))}
        </Box>
      )}

      {slotsError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {slotsError}
        </Alert>
      )}

      {showFullSchedule && provider && (
        <Box
          onClick={() => {
            // The compact view shows today, so go back to this week's slots.
            setShowFullSchedule(false);
            setCurrentWeekStart(0);
          }}
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            p: 2,
            mb: 3,
            borderRadius: 1,
            bgcolor: 'primary.lighter',
            cursor: 'pointer'
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <Avatar
              sx={{
                bgcolor: 'primary.main',
                color: 'white',
                width: 40,
                height: 40
              }}
            >
              {getInitials(provider.providerFullName)}
            </Avatar>
            <Box>
              <Typography fontWeight="bold" variant="body2">
                {provider.providerFullName}
              </Typography>
              <Typography variant="caption" color="primary.main">
                {provider.providerSpecialty}
              </Typography>
            </Box>
          </Box>
          <ExpandLessIcon color="action" />
        </Box>
      )}

      {slotsLoading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 3 }}>
          <CircularProgress size={40} />
        </Box>
      ) : providerHasNoResource ? (
        <Alert severity="info">
          {provider?.providerFullName || 'This provider'} can&apos;t be booked
          online for this appointment at this location. Please go back and
          choose another provider.
        </Alert>
      ) : !showFullSchedule ? (
        /* Compact view: today's next available times */
        <Box>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Next available appointment today at:
          </Typography>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.5,
              flexWrap: 'wrap'
            }}
          >
            {todayTimes.length > 0 ? (
              todayTimes.map((time) => (
                <Button
                  key={time}
                  variant={
                    selectedDate === todayStr && selectedTime === time
                      ? 'contained'
                      : 'outlined'
                  }
                  onClick={() => handleSelectSlot(todayStr, time)}
                >
                  {time}
                </Button>
              ))
            ) : (
              // No-availability message needs distinct styling
              // from the "Next available..." label above it.
              <Typography variant="body2" color="warning.main" fontWeight={600}>
                No available times today
              </Typography>
            )}
            {/* Bug 432494 (Issue 3): no "More" when there's nothing to
                book at all (provider has no schedule here). */}
            {canShowMore && (
              <Button variant="text" onClick={() => setShowFullSchedule(true)}>
                More
              </Button>
            )}
          </Box>
        </Box>
      ) : (
        /* Expanded view: multi-day schedule grid */
        <Box>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: { xs: 'wrap', sm: 'nowrap' },
              gap: { xs: 1, sm: 0 },
              mb: 2
            }}
          >
            <Typography variant="body2" color="text.secondary">
              Next available appointment this week at:
            </Typography>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <IconButton
                size="small"
                onClick={() =>
                  setCurrentWeekStart(Math.max(0, currentWeekStart - 1))
                }
                disabled={currentWeekStart === 0}
              >
                <ChevronLeftIcon fontSize="small" />
              </IconButton>
              <Chip
                icon={<CalendarTodayIcon fontSize="small" />}
                label={(weekDates[0] ? moment(weekDates[0]) : weekMonday).format(
                  'MMMM YYYY'
                )}
                variant="outlined"
                size="small"
              />
              <IconButton
                size="small"
                onClick={() =>
                  setCurrentWeekStart(
                    Math.min(maxWeeks - 1, currentWeekStart + 1)
                  )
                }
                disabled={currentWeekStart >= maxWeeks - 1}
              >
                <ChevronRightIcon fontSize="small" />
              </IconButton>
            </Box>
          </Box>

          {/* Mobile: up to 7 day columns don't fit, so scroll sideways
              instead of squashing the time buttons. */}
          {weekDates.length === 0 && (
            <Typography variant="body2" color="warning.main" fontWeight={600}>
              No available times this week
            </Typography>
          )}
          <Box sx={{ overflowX: { xs: 'auto', sm: 'visible' }, pb: { xs: 0.5, sm: 0 } }}>
          <Grid
            container
            spacing={1}
            sx={{ minWidth: { xs: weekDates.length * 84, sm: 0 } }}
          >
            {weekDates.map((dateStr) => (
              <Grid item xs={12 / weekDates.length} key={dateStr}>
                <Typography
                  align="center"
                  variant="caption"
                  fontWeight="bold"
                  color="text.secondary"
                  sx={{ display: 'block' }}
                >
                  {formatDayOfWeek(dateStr)}
                </Typography>
                <Typography
                  align="center"
                  variant="h6"
                  fontWeight="bold"
                  sx={{ mb: 1 }}
                >
                  {formatDate(dateStr)}
                </Typography>
                <Stack spacing={1}>
                  {weekTimesByDate[dateStr]?.length > 0 ? (
                    weekTimesByDate[dateStr].map((time) => (
                      <Button
                        key={time}
                        fullWidth
                        size="small"
                        variant={
                          selectedDate === dateStr && selectedTime === time
                            ? 'contained'
                            : 'outlined'
                        }
                        onClick={() => handleSelectSlot(dateStr, time)}
                      >
                        {time}
                      </Button>
                    ))
                  ) : (
                    <Typography
                      align="center"
                      variant="caption"
                      color="text.secondary"
                    >
                      —
                    </Typography>
                  )}
                </Stack>
              </Grid>
            ))}
          </Grid>
          </Box>
        </Box>
      )}
    </StepLayout>
  );
};

export default Step4SelectProviderSchedule;
