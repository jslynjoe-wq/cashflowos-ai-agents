'use server'

// The "Move lead" button on the Sales Admin tab calls this. It double-checks the
// lead is one of YOUR leads in a tracked pipeline before changing anything in GHL.
import { revalidatePath } from 'next/cache'
import { getOpportunity, moveOpportunity, getPipelines, MY_USER_ID, GHL_KEY } from '@/lib/ghl'

export async function moveLead(id: string, stageId: string): Promise<{ ok: boolean; message: string }> {
  if (!GHL_KEY()) return { ok: false, message: 'GHL key not set yet.' }
  try {
    const [opp, pipelines] = await Promise.all([getOpportunity(id), getPipelines()])
    const pipe = pipelines.find(p => p.id === opp.pipelineId)
    if (!pipe) return { ok: false, message: 'That lead is not in CM1D or CM2D.' }
    if (opp.assignedTo !== MY_USER_ID()) return { ok: false, message: 'That lead is not assigned to you.' }
    const stage = pipe.stages.find(s => s.id === stageId)
    if (!stage) return { ok: false, message: 'Pick a stage from this pipeline.' }
    if (opp.pipelineStageId === stageId) return { ok: true, message: `Already in “${stage.name}”.` }
    await moveOpportunity(id, pipe.id, stageId)
    revalidatePath('/admin')
    return { ok: true, message: `Moved to “${stage.name}” ✅` }
  } catch (e) {
    console.error('[admin] move failed', e)
    return { ok: false, message: 'GHL refused the move — check the key has “Edit Opportunities”.' }
  }
}
