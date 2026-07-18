/**
 * What this file does:
 * Selects the next upstream node using a simple round-robin cursor per service.
 * What calls it:
 * src/services/gateway/gateway-execution-service.ts.
 * What it calls:
 * Only local memory state.
 * One thing a junior engineer would likely get wrong:
 * Picking the first active node every time and calling it load balancing, which hides failover and hot-spot issues.
 */
type NodeLike = {
  id: string;
};

const serviceCursor = new Map<string, number>();

export function selectRoundRobinNode<T extends NodeLike>(serviceId: string, nodes: T[]): T | null {
  if (nodes.length === 0) {
    return null;
  }

  const currentIndex = serviceCursor.get(serviceId) ?? 0;
  const nextNode = nodes[currentIndex % nodes.length];

  serviceCursor.set(serviceId, (currentIndex + 1) % nodes.length);

  return nextNode;
}
