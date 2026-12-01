export interface LayerAttemptCardLike {
  id: string;
  parent_card_id?: string | null;
  status_group_uid?: string | null;
  layer_index?: number | null;
}

export interface LayerAttemptIdentity {
  layerGroupId: string;
  currentLayerId: string;
  currentLayerIndex: number;
  totalLayers: number;
}

export interface LayerAttemptSnapshot {
  layer_group_id: string;
  current_layer_id: string;
  current_layer_index: number;
  total_layers: number;
  played_layer_ids: string[];
  played_layers_count: number;
  all_layers_played: boolean;
}

export interface LayerAttemptState {
  playedLayerIdsByGroup: Readonly<Record<string, readonly string[]>>;
}

export function createLayerAttemptState(): LayerAttemptState {
  return { playedLayerIdsByGroup: {} };
}

export function resolveLayerAttemptIdentity(
  card: LayerAttemptCardLike,
  totalLayers: number | null | undefined,
): LayerAttemptIdentity {
  const normalizedTotal = Math.max(1, Math.floor(Number(totalLayers) || 1));
  const index = Math.max(0, Math.min(normalizedTotal - 1, Math.floor(Number(card.layer_index) || 0)));
  return {
    layerGroupId: card.status_group_uid ?? card.parent_card_id ?? card.id,
    currentLayerId: card.id,
    currentLayerIndex: index,
    totalLayers: normalizedTotal,
  };
}

function readPlayedIds(state: LayerAttemptState, groupId: string): string[] {
  return [...(state.playedLayerIdsByGroup[groupId] ?? [])];
}

export function snapshotLayerAttempt(
  state: LayerAttemptState,
  identity: LayerAttemptIdentity,
): LayerAttemptSnapshot {
  const playedLayerIds = readPlayedIds(state, identity.layerGroupId);
  return {
    layer_group_id: identity.layerGroupId,
    current_layer_id: identity.currentLayerId,
    current_layer_index: identity.currentLayerIndex,
    total_layers: identity.totalLayers,
    played_layer_ids: playedLayerIds,
    played_layers_count: playedLayerIds.length,
    all_layers_played: playedLayerIds.length >= identity.totalLayers,
  };
}

export function markLayerPlayed(
  state: LayerAttemptState,
  identity: LayerAttemptIdentity,
): { state: LayerAttemptState; snapshot: LayerAttemptSnapshot } {
  const playedLayerIds = readPlayedIds(state, identity.layerGroupId);
  if (!playedLayerIds.includes(identity.currentLayerId)) playedLayerIds.push(identity.currentLayerId);
  const nextState: LayerAttemptState = {
    playedLayerIdsByGroup: {
      ...state.playedLayerIdsByGroup,
      [identity.layerGroupId]: playedLayerIds,
    },
  };
  return { state: nextState, snapshot: snapshotLayerAttempt(nextState, identity) };
}
