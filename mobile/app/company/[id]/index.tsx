import { useLocalSearchParams } from 'expo-router'
import CompanyScreen from '../../../src/features/company/CompanyScreen'

export default function CompanyRoute() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <CompanyScreen id={id} />
}
