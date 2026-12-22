import { CalendarDays } from 'lucide-react'
import { WeekPrefs, isEmptyWeekPrefs, summarizeWeekPrefs, weekPrefsAgeDays } from '../../../../lib/weekPrefs'

/** Al montar el menú: cómo va a ser la semana del cliente en la cocina, tal como la ha contado él en su app. */
export function WeekPrefsSummary({ prefs, personalMode }: { prefs?: WeekPrefs; personalMode?: boolean }) {
  if (!prefs || isEmptyWeekPrefs(prefs)) return null
  const age = weekPrefsAgeDays(prefs)
  const when = age === null ? '' : age === 0 ? 'hoy' : age === 1 ? 'ayer' : `hace ${age} días`
  return (
    <div className="card p-4">
      <p className="text-xs font-bold uppercase tracking-wider text-muted flex items-center gap-1.5 mb-2">
        <CalendarDays className="w-3.5 h-3.5" /> {personalMode ? 'Tu semana en la cocina' : 'Su semana en la cocina'}
      </p>
      <ul className="space-y-1">{summarizeWeekPrefs(prefs).map(l => <li key={l} className="text-sm">{l}</li>)}</ul>
      {when && (
        <p className={`text-xs mt-2 ${age !== null && age > 7 ? 'text-notice font-semibold' : 'text-muted'}`}>
          {personalMode ? 'Lo actualizaste' : 'Lo actualizó'} {when}{age !== null && age > 7 ? ': puede que ya no valga para esta semana.' : '.'}
        </p>
      )}
    </div>
  )
}
