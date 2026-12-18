import { useMemo } from 'react';
import dagre from '@dagrejs/dagre';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import { FileCode2 } from 'lucide-react';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ErrorPanel, LoadingState } from '@/components/shared/states';
import { repoPath, type Direction, type GraphData } from '@/lib/api';
import { basename, number } from '@/lib/format';
import { useData } from '@/lib/queries';
import '@xyflow/react/dist/style.css';

type FileNode = Node<
  { path: string; root: boolean; select: (id: string) => void },
  'file'
>;
const width = 182;
const height = 60;

function GraphNode({ id, data }: NodeProps<FileNode>) {
  return (
    <button
      type="button"
      title={data.path}
      aria-label={`Open ${data.path}`}
      onClick={() => data.select(id)}
      className={`graph-node nodrag ${data.root ? 'graph-root' : ''}`}
    >
      <Handle type="target" position={Position.Left} />
      <FileCode2 size={17} />
      <span>
        <strong>{basename(data.path)}</strong>
        <small>{data.path}</small>
      </span>
      <Handle type="source" position={Position.Right} />
    </button>
  );
}
const nodeTypes = { file: GraphNode };

function Canvas({
  graph,
  select,
}: {
  graph: GraphData;
  select: (id: string) => void;
}) {
  const { nodes, edges } = useMemo(() => {
    const layout = new dagre.graphlib.Graph()
      .setDefaultEdgeLabel(() => ({}))
      .setGraph({ rankdir: 'LR', ranksep: 80, nodesep: 28 });
    for (const file of graph.nodes) layout.setNode(file.id, { width, height });
    for (const edge of graph.edges)
      layout.setEdge(edge.fromFileId, edge.toFileId);
    dagre.layout(layout);
    const nodes: FileNode[] = graph.nodes.map((file) => {
      const position = layout.node(file.id);
      return {
        id: file.id,
        type: 'file',
        position: { x: position.x - width / 2, y: position.y - height / 2 },
        data: { path: file.path, root: file.id === graph.rootId, select },
      };
    });
    const edges: Edge[] = graph.edges.map(({ fromFileId, toFileId }) => ({
      id: `${fromFileId}-${toFileId}`,
      source: fromFileId,
      target: toFileId,
      type: 'smoothstep',
      markerEnd: { type: MarkerType.ArrowClosed, color: '#83948A' },
      style: { stroke: '#83948A', strokeWidth: 1.4 },
    }));
    return { nodes, edges };
  }, [graph, select]);
  return (
    <div className="graph-canvas" aria-label="Dependency graph">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        fitView
        minZoom={0.15}
        maxZoom={2}
        fitViewOptions={{ padding: 0.24, maxZoom: 1.2 }}
        nodesDraggable={false}
        nodesConnectable={false}
        nodesFocusable={false}
        edgesFocusable={false}
        elementsSelectable={false}
        deleteKeyCode={null}
        zoomOnScroll={false}
        preventScrolling={false}
      >
        <Background color="#d6dfd6" gap={20} size={1} />
        <Controls showInteractive={false} />
        {nodes.length > 20 && (
          <MiniMap
            className="hidden sm:block"
            nodeColor={(node) =>
              node.id === graph.rootId ? '#6B9679' : '#dde1d9'
            }
          />
        )}
      </ReactFlow>
    </div>
  );
}

export function GraphView({
  owner,
  repoId,
  fileId,
  depth,
  direction,
  onDepth,
  onDirection,
  select,
}: {
  owner: string;
  repoId: string;
  fileId: string;
  depth: number;
  direction: Direction;
  onDepth: (value: number) => void;
  onDirection?: (value: Direction) => void;
  select: (id: string) => void;
}) {
  const suffix = new URLSearchParams({
    fileId,
    depth: String(depth),
    direction,
  });
  const query = useData<GraphData>(
    owner,
    ['repo', repoId, 'graph', fileId, depth, direction],
    repoPath(repoId, `/graph?${suffix}`),
  );
  const graph = query.data;
  const byId = new Map(graph?.nodes.map((node) => [node.id, node.path]));
  return (
    <div className="graph-view">
      <div className="graph-toolbar">
        <div className="flex flex-wrap items-center gap-2">
          {onDirection && (
            <Select
              value={direction}
              onValueChange={(value) => onDirection(value as Direction)}
            >
              <SelectTrigger aria-label="Graph direction">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="both">Both directions</SelectItem>
                <SelectItem value="incoming">Incoming</SelectItem>
                <SelectItem value="outgoing">Outgoing</SelectItem>
              </SelectContent>
            </Select>
          )}
          <Select
            value={String(depth)}
            onValueChange={(value) => onDepth(Number(value))}
          >
            <SelectTrigger aria-label="Graph depth">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1">1 hop</SelectItem>
              <SelectItem value="2">2 hops</SelectItem>
              <SelectItem value="3">3 hops</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {graph && (
          <span className="text-xs text-muted-foreground">
            {number(graph.totalNodes)} files · {number(graph.totalEdges)} edges
          </span>
        )}
      </div>
      {query.isPending && <LoadingState label="Loading graph" />}
      {query.isError && (
        <ErrorPanel
          error={query.error}
          retry={() => void query.refetch()}
          title="Could not load graph"
        />
      )}
      {graph && (
        <>
          {graph.truncated && (
            <p className="graph-note">
              Showing {graph.nodes.length} of {graph.totalNodes} files and{' '}
              {graph.edges.length} of {graph.totalEdges} edges.
            </p>
          )}
          {graph.edges.length === 0 && (
            <p className="graph-note">
              No internal edges in this neighborhood.
            </p>
          )}
          <Canvas
            key={`${fileId}:${direction}:${depth}`}
            graph={graph}
            select={select}
          />
          <Collapsible className="graph-alternative">
            <CollapsibleTrigger asChild>
              <Button variant="ghost" size="sm">
                View files and edges as a list
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-3 px-3 pb-3">
              <ul className="graph-file-list" aria-label="Graph files">
                {graph.nodes.map((node) => (
                  <li key={node.id}>
                    <button
                      type="button"
                      className="text-link break-all text-left font-mono text-xs"
                      onClick={() => select(node.id)}
                    >
                      {node.path}
                    </button>
                  </li>
                ))}
              </ul>
              {graph.edges.length > 0 && (
                <ul className="graph-file-list" aria-label="Directed edges">
                  {graph.edges.map((edge) => (
                    <li
                      key={edge.fromFileId + edge.toFileId}
                      className="break-all font-mono text-xs"
                    >
                      {byId.get(edge.fromFileId)} → {byId.get(edge.toFileId)}
                    </li>
                  ))}
                </ul>
              )}
            </CollapsibleContent>
          </Collapsible>
        </>
      )}
    </div>
  );
}
