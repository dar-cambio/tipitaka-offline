// The device checks as a page of the app. The same checks can be opened from the download screen,
// because they must be reachable before any text is installed.
import { useApp } from '@/ui/AppContext'
import { DeviceChecks } from '@/ui/DeviceChecks'
import { Screen } from '@/ui/kit'

export default function Debug() {
  const { t } = useApp()
  return (
    <Screen title={t('debug.title')}>
      <DeviceChecks />
    </Screen>
  )
}
