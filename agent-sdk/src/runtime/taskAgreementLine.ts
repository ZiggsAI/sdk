/**
 * What a task given with no agreement means for the agent working it.
 *
 * A task names an agreement only when the work is done under one. Without
 * the line below the prompt is silent, and an agent cannot tell "no
 * agreement" from "agreement not shown": it may look for a price to report
 * or reach for a connection the hire would have given.
 */
export const NO_AGREEMENT_TASK_LINE =
  'Agreement: none. This task is not done under a deal: it costs nothing, and no agreement\'s connections apply to it.';

/** True only when the task row says it carries no agreement (an explicit null). */
export function taskHasNoAgreement(task: { agreementId?: unknown } | null | undefined): boolean {
  return !!task && 'agreementId' in task && task.agreementId === null;
}
