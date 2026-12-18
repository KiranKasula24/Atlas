type Vertex = { id: string; path: string };
type Direction = 'incoming' | 'outgoing' | 'both';

export function createGraph(files: Vertex[]) {
  const indexes = new Map(files.map((file, index) => [file.id, index]));
  const incoming = files.map((): number[] => []);
  const outgoing = files.map((): number[] => []);
  return { files, indexes, incoming, outgoing };
}

export type DependencyGraph = ReturnType<typeof createGraph>;

export function circularGroups({ files, outgoing }: DependencyGraph) {
  const discovered = files.map(() => -1);
  const low = files.map(() => -1);
  const onStack = new Set<number>();
  const stack: number[] = [];
  const components: number[][] = [];
  let order = 0;
  // Archive admission bounds recursion to 1,500 vertices.
  function visit(vertex: number) {
    discovered[vertex] = low[vertex] = order++;
    stack.push(vertex);
    onStack.add(vertex);
    for (const neighbor of outgoing[vertex] ?? []) {
      if (discovered[neighbor] === -1) {
        visit(neighbor);
        low[vertex] = Math.min(low[vertex] ?? 0, low[neighbor] ?? 0);
      } else if (onStack.has(neighbor)) {
        low[vertex] = Math.min(low[vertex] ?? 0, discovered[neighbor] ?? 0);
      }
    }
    if (low[vertex] !== discovered[vertex]) return;
    const group: number[] = [];
    for (let member = stack.pop(); member !== undefined; member = stack.pop()) {
      onStack.delete(member);
      group.push(member);
      if (member === vertex) break;
    }
    if (group.length > 1 || outgoing[vertex]?.includes(vertex))
      components.push(group.sort((a, b) => a - b));
  }
  for (const vertex of files.keys())
    if (discovered[vertex] === -1) visit(vertex);
  return components.sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0));
}

type Step = { distance: number; next: number | null };

function traverse(
  graph: DependencyGraph,
  root: number,
  direction: Direction,
  maxDepth = Infinity,
) {
  const visited = new Map<number, Step>([[root, { distance: 0, next: null }]]);
  const queue = [root];
  for (const vertex of queue) {
    const step = visited.get(vertex);
    if (!step || step.distance >= maxDepth) continue;
    const outgoing = graph.outgoing[vertex] ?? [];
    const incoming = graph.incoming[vertex] ?? [];
    const neighbors =
      direction === 'outgoing'
        ? outgoing
        : direction === 'incoming'
          ? incoming
          : [...outgoing, ...incoming].sort((a, b) => a - b);
    for (const neighbor of neighbors) {
      if (visited.has(neighbor)) continue;
      visited.set(neighbor, { distance: step.distance + 1, next: vertex });
      queue.push(neighbor);
    }
  }
  return visited;
}

export function impact(
  graph: DependencyGraph,
  root: number,
  page: number,
  pageSize: number,
) {
  const visited = traverse(graph, root, 'incoming');
  const results = [...visited.entries()]
    .filter(([vertex]) => vertex !== root)
    .sort(([a, left], [b, right]) => left.distance - right.distance || a - b)
    .map(([vertex, step]) => ({
      vertex,
      ...step,
      isTest: /(?:^|\/)__tests__\/|\.(?:test|spec)\.[^/]+$/i.test(
        graph.files[vertex]?.path ?? '',
      ),
    }));
  const direct = results.filter(({ distance }) => distance === 1).length;
  const items = results
    .slice((page - 1) * pageSize, page * pageSize)
    .map(({ vertex, distance, isTest }) => {
      const pathToTarget: Vertex[] = [];
      for (
        let current: number | null = vertex;
        current !== null;
        current = visited.get(current)?.next ?? null
      ) {
        const file = graph.files[current];
        if (file) pathToTarget.push(file);
      }
      return {
        fileId: graph.files[vertex]?.id,
        path: graph.files[vertex]?.path,
        distance,
        pathToTarget,
        isTest,
      };
    });
  return {
    target: graph.files[root],
    total: results.length,
    direct,
    transitive: results.length - direct,
    tests: results.filter(({ isTest }) => isTest).length,
    page,
    pageSize,
    items,
  };
}

export function neighborhood(
  graph: DependencyGraph,
  root: number,
  depth: number,
  direction: Direction,
) {
  const visited = traverse(graph, root, direction, depth);
  const vertices = new Set([...visited.keys()].slice(0, 100));
  const edges: { fromFileId: string; toFileId: string }[] = [];
  let totalEdges = 0;
  for (const vertex of visited.keys()) {
    for (const target of graph.outgoing[vertex] ?? []) {
      if (!visited.has(target)) continue;
      totalEdges++;
      const from = graph.files[vertex];
      const to = graph.files[target];
      if (
        edges.length < 500 &&
        vertices.has(vertex) &&
        vertices.has(target) &&
        from &&
        to
      ) {
        edges.push({ fromFileId: from.id, toFileId: to.id });
      }
    }
  }
  return {
    rootId: graph.files[root]?.id,
    depth,
    direction,
    nodes: [...vertices].map((vertex) => ({
      ...graph.files[vertex],
      distance: visited.get(vertex)?.distance,
    })),
    edges,
    totalNodes: visited.size,
    totalEdges,
    truncated: visited.size > vertices.size || totalEdges > edges.length,
  };
}
