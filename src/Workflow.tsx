import { useEffect, useMemo, useRef } from 'react';
import {
  Background, BackgroundVariant, Handle, Position, ReactFlow, ReactFlowProvider, useReactFlow,
  type Edge, type Node, type NodeProps,
} from '@xyflow/react';
import { Check, Circle, Focus, GitBranch, Maximize, Minus, Plus } from 'lucide-react';
import { GROUPS, LAST_STAGE, STEPS, type Pipeline, type Step, type StepId } from './pipeline';
import '@xyflow/react/dist/style.css';

type FlowNode = Node<{ step: Step; status: string }, 'pipeline'>;
function PipelineNode({ data, selected }: NodeProps<FlowNode>) {
  const { step, status } = data;
  const Icon = step.icon;
  return <article className={`flow-node ${step.family} ${selected ? 'selected' : ''} node-${status}`}>
    <Handle id="entrada" type="target" position={Position.Left} isConnectable={false} className={step.id === 'sources' ? 'unused-handle' : undefined} />
    <div className="flow-node-top"><span className="node-icon"><Icon size={17} strokeWidth={1.7} /></span><span className="node-id">{step.number}</span><span className="node-state" title={status === 'complete' ? 'Etapa concluída' : status === 'active' ? 'Etapa em exibição' : 'Aguardando etapa'}>{status === 'complete' ? <Check size={11} strokeWidth={2.6} /> : <Circle size={7} fill={status === 'active' ? 'currentColor' : 'none'} />}</span></div>
    <div className="flow-node-title">{step.title}</div><div className="flow-node-sub">{step.subtitle}</div>
    <Handle id="saida" type="source" position={Position.Right} isConnectable={false} className={step.family === 'consumer' ? 'unused-handle' : undefined} />
  </article>;
}
const nodeTypes = { pipeline: PipelineNode };
const links: [StepId, StepId][] = [
  ['sources', 'ingest'], ['ingest', 'normalize'], ['normalize', 'parquet'], ['parquet', 'spatial'],
  ['spatial', 'publish'], ['publish', 'cdn'], ['publish', 'api'],
  ['api', 'bank'], ['api', 'portal'], ['cdn', 'portal'], ['cdn', 'research'],
];
const coordinates = [
  [0, 136], [194, 136], [388, 136], [582, 136], [776, 136], [970, 136],
  [1180, 212], [1180, 64], [1395, 0], [1395, 136], [1395, 273],
];
const stageIndex = (id: StepId) => GROUPS.findIndex(group => group.includes(id));
const fit = { padding: '20px' as const, minZoom: .22, maxZoom: 1.38 };

function Graph({ pipeline, selected, onSelect, fullscreen }: { pipeline: Pipeline; selected: StepId; onSelect: (id: StepId) => void; fullscreen: () => void }) {
  const flow = useReactFlow<FlowNode>();
  const canvas = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!canvas.current) return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { void flow.fitView(fit); });
    });
    observer.observe(canvas.current);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [flow]);
  const nodes: FlowNode[] = useMemo(() => STEPS.map((step, index) => {
    const stage = stageIndex(step.id);
    const status = stage > LAST_STAGE(pipeline.scenario) ? 'idle' : stage < pipeline.stage ? 'complete' : stage === pipeline.stage ? 'active' : 'idle';
    return { id: step.id, type: 'pipeline', data: { step, status }, selected: selected === step.id,
      sourcePosition: Position.Right, targetPosition: Position.Left,
      position: { x: coordinates[index][0], y: coordinates[index][1] }, ariaLabel: `Inspecionar ${step.title}` };
  }), [selected, pipeline.stage, pipeline.scenario]);
  const edges: Edge[] = useMemo(() => links.map(([source, target]) => {
    const stage = stageIndex(target);
    const running = pipeline.state === 'running' && stage === pipeline.stage;
    return { id: `${source}-${target}`, source, target, sourceHandle: 'saida', targetHandle: 'entrada', type: 'default', animated: running,
      ariaLabel: `Conexão de ${STEPS.find(step => step.id === source)?.title} para ${STEPS.find(step => step.id === target)?.title}`,
      className: stage < pipeline.stage && stage <= LAST_STAGE(pipeline.scenario) ? 'edge-complete' : running ? 'edge-active' : '' };
  }), [pipeline.stage, pipeline.state, pipeline.scenario]);

  return <div className="workflow-canvas" ref={canvas}>
    <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView fitViewOptions={fit} minZoom={.22} maxZoom={2}
      edgesFocusable={false} nodesDraggable={false} nodesConnectable={false} elementsSelectable={false} panOnDrag zoomOnDoubleClick={false}
      onInit={instance => { void instance.fitView(fit); }}
      onNodeClick={(_, node) => onSelect(node.id as StepId)}
      onKeyDown={event => {
        if (event.key === 'Enter' || event.key === ' ') {
          const node = (event.target as HTMLElement).closest<HTMLElement>('.react-flow__node');
          if (node?.dataset.id) { event.preventDefault(); onSelect(node.dataset.id as StepId); }
        }
      }}
      ariaLabelConfig={{ 'node.a11yDescription.default': 'Pressione Enter para inspecionar esta etapa.' }}
      proOptions={{ hideAttribution: true }}>
      <Background variant={BackgroundVariant.Dots} gap={19} size={1.2} color="#cbd6ce" />
    </ReactFlow>
    <div className="graph-label"><GitBranch size={14} /> Pipeline de publicação</div>
    <div className="graph-legend"><span><i className="legend-wait" /> Aguardando</span><span><i className="legend-active" /> Em exibição</span><span><i className="legend-done" /> Concluído</span></div>
    <div className="graph-tools" aria-label="Controles do canvas">
      <button className="icon-btn" aria-label="Aproximar" title="Aproximar" onClick={() => void flow.zoomIn({ duration: 200 })}><Plus size={16} /></button>
      <button className="icon-btn" aria-label="Afastar" title="Afastar" onClick={() => void flow.zoomOut({ duration: 200 })}><Minus size={16} /></button>
      <button className="icon-btn" aria-label="Centralizar workflow" title="Centralizar workflow" onClick={() => void flow.fitView({ ...fit, duration: 300 })}><Focus size={15} /></button>
      <button className="icon-btn" aria-label="Tela cheia" title="Tela cheia" onClick={fullscreen}><Maximize size={14} /></button>
    </div>
  </div>;
}

export function Workflow(props: Parameters<typeof Graph>[0]) {
  return <ReactFlowProvider><Graph {...props} /></ReactFlowProvider>;
}
