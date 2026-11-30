import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'react-hot-toast'
import { FiAlertTriangle, FiCheckCircle, FiRefreshCw, FiTrash2 } from 'react-icons/fi'
import api from '../services/api'
import { APPARATUS_BADGE, errorMessage, fmtScore } from '../utils/competition'

/** The final-round setup and sheets of a competition (shared by the board and this panel). */
export const useFinalRound = (competitionId) => useQuery({
  queryKey: ['final-round', competitionId],
  queryFn: async () => (await api.get(`/admin/competitions/${competitionId}/final-round`)).data.data
})

/** Sheet ids of the final round in board order, for "Next sheet". */
export const finalSheetOrder = (data) => (data?.age_groups || [])
  .filter((g) => data.config?.group_ids.includes(g.age_group_id))
  .flatMap((g) => g.apparatus.map((a) => a.sheet?.id).filter(Boolean))

/**
 * Final round: the top N of chosen age groups perform again on their own score sheets
 * (one per age group and apparatus) and are ranked all together on the Results page.
 * Here the admin picks the age groups and N, creates / updates the sheets from the
 * current age-group rankings, and opens a sheet to score it.
 */
const FinalRoundSetup = ({ competitionId, sheetId, onOpenSheet }) => {
  const queryClient = useQueryClient()
  const { data, isLoading } = useFinalRound(competitionId)
  const [groupIds, setGroupIds] = useState([])
  const [qualifiers, setQualifiers] = useState(3)
  const [top, setTop] = useState(12)

  // Start from the saved setup (again whenever it is saved); with none, every age group is ticked
  const savedSetup = data ? JSON.stringify(data.config) : null
  useEffect(() => {
    if (!data) return
    const cfg = data.config
    setGroupIds(cfg ? cfg.group_ids : data.age_groups.map((g) => g.age_group_id))
    setQualifiers(cfg?.qualifiers ?? data.defaults.qualifiers)
    setTop(cfg?.top ?? data.defaults.top)
  }, [savedSetup]) // eslint-disable-line react-hooks/exhaustive-deps

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['final-round', competitionId] })
    queryClient.invalidateQueries({ queryKey: ['results'] })
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      const body = { group_ids: groupIds, qualifiers: Number(qualifiers), top: Number(top) }
      try {
        return await api.post(`/admin/competitions/${competitionId}/final-round`, body)
      } catch (error) {
        const res = error?.response
        if (res?.status === 409 && res.data?.needs_confirm) {
          if (!window.confirm(`${res.data.message}\n\nCreate the final-round sheets anyway? You can update them later.`)) return null
          return api.post(`/admin/competitions/${competitionId}/final-round`, { ...body, force: true })
        }
        throw error
      }
    },
    onSuccess: (res) => {
      if (!res) return
      toast.success(res.data.message)
      refresh()
    },
    onError: (error) => toast.error(errorMessage(error, 'Failed to save the final round'))
  })

  const removeMutation = useMutation({
    mutationFn: () => api.delete(`/admin/competitions/${competitionId}/final-round`),
    onSuccess: (res) => { toast.success(res.data.message); refresh() },
    onError: (error) => toast.error(errorMessage(error, 'Failed to remove the final round'))
  })

  if (isLoading || !data) return <div className="card text-center py-10 text-gray-500">Loading…</div>

  const cfg = data.config
  const final = data.final
  const toggle = (id) => setGroupIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))
  const q = Number(qualifiers) || 0
  const preview = data.age_groups.filter((g) => groupIds.includes(g.age_group_id))
    .reduce((n, g) => n + g.ranked.filter((p) => p.rank <= q).length, 0)
  const changed = !cfg || cfg.qualifiers !== Number(qualifiers) || cfg.top !== Number(top) ||
    cfg.group_ids.length !== groupIds.length || cfg.group_ids.some((id) => !groupIds.includes(id))
  const finalGroups = data.age_groups.filter((g) => cfg?.group_ids.includes(g.age_group_id))

  return (
    <div className="space-y-4 print:hidden">
      <div className="card p-4 space-y-4">
        <div>
          <h2 className="font-semibold text-lg">Final round</h2>
          <p className="text-sm text-gray-500">
            The top players of each ticked age group perform again on new score sheets (one per age group and apparatus).
            Their final-round marks are ranked all together on the Results page.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-4">
          <label className="text-sm">
            <span className="block text-gray-600 mb-1">Top from each age group</span>
            <input type="number" min="1" max="20" value={qualifiers} onChange={(e) => setQualifiers(e.target.value)} className="input w-24" />
          </label>
          <label className="text-sm">
            <span className="block text-gray-600 mb-1">Final result: top</span>
            <input type="number" min="1" max="500" value={top} onChange={(e) => setTop(e.target.value)} className="input w-24" />
          </label>
          <span className="text-sm text-gray-500 pb-2">{preview} finalist{preview === 1 ? '' : 's'} right now</span>
        </div>

        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
          {data.age_groups.map((g) => {
            const on = groupIds.includes(g.age_group_id)
            const done = g.progress.rows_total > 0 && g.progress.rows_scored === g.progress.rows_total
            const who = g.ranked.filter((p) => p.rank <= q)
            return (
              <label key={g.age_group_id} className={`rounded-lg border p-3 text-sm cursor-pointer ${on ? 'border-primary-400 bg-primary-50/50' : 'opacity-70'}`}>
                <div className="flex items-center gap-2">
                  <input type="checkbox" checked={on} onChange={() => toggle(g.age_group_id)} />
                  <span className="font-medium">{g.group_name}</span>
                  <span className={`ml-auto text-xs ${done ? 'text-green-700' : 'text-amber-700'}`}>
                    {g.progress.rows_scored}/{g.progress.rows_total} scored
                  </span>
                </div>
                {on && (
                  <ol className="mt-2 space-y-0.5 text-xs text-gray-600">
                    {who.length === 0 ? <li className="text-gray-400">No scores yet</li> : who.map((p) => (
                      <li key={p.player_id} className="flex gap-2">
                        <span className="w-4 text-right">{p.rank}.</span>
                        <span className="truncate flex-1" title={p.team_name}>{p.name_marathi || p.name}</span>
                        <span className="tabular-nums">{fmtScore(p.total)}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </label>
            )
          })}
        </div>

        {cfg && final && !final.up_to_date && !changed && (
          <p className="text-sm text-amber-700 flex items-center gap-2">
            <FiAlertTriangle /> The age-group rankings changed since the sheets were made — press Update to bring the qualifiers up to date.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending || groupIds.length === 0}
            className="btn btn-primary inline-flex items-center gap-2"
          >
            <FiRefreshCw className={saveMutation.isPending ? 'animate-spin' : ''} />
            {cfg ? 'Update final-round sheets' : 'Create final-round sheets'}
          </button>
          {cfg && (
            <button
              onClick={() => window.confirm('Remove the final round and its (unscored) sheets?') && removeMutation.mutate()}
              disabled={removeMutation.isPending}
              className="btn btn-outline inline-flex items-center gap-2 text-red-700"
            >
              <FiTrash2 /> Remove final round
            </button>
          )}
          <span className="text-xs text-gray-500">
            Ties at the cut-off all go through. Players already scored in the final are never taken off automatically.
          </span>
        </div>
      </div>

      {finalGroups.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {finalGroups.map((g) => (
            <div key={g.age_group_id} className="card p-4">
              <h3 className="font-semibold mb-3">{g.group_name}</h3>
              <ul className="space-y-2">
                {g.apparatus.map((a) => {
                  const s = a.sheet
                  if (!s) {
                    return (
                      <li key={a.competition_category_id} className="text-sm text-gray-400 flex items-center gap-2">
                        <span className={`text-xs rounded-full px-2 py-0.5 ${APPARATUS_BADGE[a.apparatus]}`}>{a.label}</span>
                        no qualifiers yet
                      </li>
                    )
                  }
                  const active = String(s.id) === String(sheetId)
                  const done = s.player_count > 0 && s.scored_count === s.player_count
                  return (
                    <li key={a.competition_category_id}>
                      <button
                        onClick={() => onOpenSheet(s.id)}
                        className={`w-full text-left rounded-lg border px-3 py-2 transition-colors ${active ? 'border-primary-500 bg-primary-50' : 'hover:bg-gray-50'}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-xs rounded-full px-2 py-0.5 ${APPARATUS_BADGE[a.apparatus]}`}>{a.label}</span>
                          {s.status === 'submitted'
                            ? <FiCheckCircle className="text-green-600 shrink-0" title="Submitted" />
                            : done && <span className="w-2 h-2 rounded-full bg-green-500 shrink-0" title="All scored" />}
                        </div>
                        <div className="text-xs text-gray-500 mt-1">{s.scored_count}/{s.player_count} scored</div>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default FinalRoundSetup
