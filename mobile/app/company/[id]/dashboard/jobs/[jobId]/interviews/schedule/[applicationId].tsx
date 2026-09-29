import { useLocalSearchParams } from 'expo-router'
import ScheduleInterviewScreen from '../../../../../../../../src/features/company/ScheduleInterviewScreen'

export default function ScheduleInterviewRoute() {
  const { id, jobId, applicationId } = useLocalSearchParams<{ id: string; jobId: string; applicationId: string }>()
  return <ScheduleInterviewScreen companyId={id} jobId={jobId} applicationId={applicationId} />
}
