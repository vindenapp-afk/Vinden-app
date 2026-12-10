import { useLocalSearchParams } from 'expo-router'
import InterviewScreen from '../../../src/features/work/InterviewScreen'

export default function WorkInterviewRoute() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <InterviewScreen id={id} />
}
