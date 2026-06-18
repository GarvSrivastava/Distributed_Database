
import React, { useState, useEffect, useRef } from 'react';
import { Terminal, Database, Activity, Server, X, Power, RefreshCw, Zap, BarChart, DatabaseZap, Crown } from 'lucide-react';

const Pulse = ({ startX, startY, endX, endY, color, duration, onComplete }) => {
    const [style, setStyle] = useState({ left: startX, top: startY, opacity: 0 });

    useEffect(() => {
        requestAnimationFrame(() => requestAnimationFrame(() => {
            setStyle({ left: endX, top: endY, opacity: 1, transition: `all ${duration}s cubic-bezier(0.4, 0, 0.2, 1)` });
        }));
        const timer = setTimeout(() => {
            setStyle(prev => ({ ...prev, opacity: 0 }));
            setTimeout(onComplete, 200); 
        }, (duration * 1000) + 100);
        return () => clearTimeout(timer);
    }, [endX, endY, duration, onComplete]);

    return (
        <div className="absolute w-3 h-3 rounded-full z-20 pointer-events-none"
            style={{ ...style, backgroundColor: color, boxShadow: `0 0 15px 2px ${color}`, transform: 'translate(-50%, -50%)' }} />
    );
};

export default function App() {
    const [logs, setLogs] = useState([{text: '⚡ Sentinel Cluster UI Online.', type: 'info'}]);
    const [input, setInput] = useState('');
    const [ws, setWs] = useState(null);
    const [connected, setConnected] = useState(false);
    const [pulses, setPulses] = useState([]);
    
    // Unified node state for dynamic swapping
    const [nodes, setNodes] = useState([
        { id: 1, container: 'db_master', port: 8001, status: 'online', flash: false },
        { id: 2, container: 'db_follower_1', port: 8002, status: 'online', flash: false },
        { id: 3, container: 'db_follower_2', port: 8003, status: 'online', flash: false }
    ]);
    
    const [activeMasterPort, setActiveMasterPort] = useState(8001);
    const [metrics, setMetrics] = useState({ writes: 0, reads: 0, latency: 0 });
    const [memoryData, setMemoryData] = useState({}); 
    
    const requestStartTime = useRef(0);
    const [selectedPort, setSelectedPort] = useState(null);
    const logsEndRef = useRef(null);
    const pulseIdCounter = useRef(0);

    const fetchMemoryForSelected = () => {
        if (!ws || selectedPort === null) return;
        ws.send(JSON.stringify({ type: 'DB_CMD', targetPort: selectedPort, command: 'DUMP' }));
    };

    useEffect(() => {
        const socket = new WebSocket('ws://localhost:3000');
        socket.onopen = () => setConnected(true);
        socket.onclose = () => setConnected(false); 
        
        socket.onmessage = (event) => {
            const data = JSON.parse(event.data);

            if (data.type === 'DB_REPLY') {
                if (data.command === 'DUMP') {
                    setMemoryData(prev => ({ ...prev, [data.port]: data.reply }));
                } else {
                    const latency = Date.now() - requestStartTime.current;
                    setLogs(prev => [...prev, {text: `[DB Reply] (${latency}ms): ${data.reply}`, type: 'reply'}]);
                    setMetrics(prev => ({ ...prev, latency }));
                    
                    if (data.reply === "OK") triggerReplicationAnimation();
                }
            } else if (data.type === 'SYSTEM_LOG') {
                setLogs(prev => [...prev, {text: data.message, type: 'system'}]);
            } else if (data.type === 'ELECTION_LOG') {
                setLogs(prev => [...prev, {text: data.message, type: 'election'}]);
            } else if (data.type === 'NEW_MASTER') {
                setActiveMasterPort(data.port);
            } else if (data.type === 'INFRA_STATUS') {
                setNodes(prev => prev.map(n => n.container === data.container ? { ...n, status: data.status } : n));
                setLogs(prev => [...prev, {text: `🔧 Docker: ${data.container} physically went ${data.status.toUpperCase()}`, type: 'infra'}]);
            }
        };
        
        setWs(socket);
        return () => socket.close();
    }, []);

    useEffect(() => {
        if (selectedPort !== null && connected) fetchMemoryForSelected();
    }, [selectedPort, connected]);

    // Force terminal to scroll to the very bottom on new logs
    useEffect(() => {
        logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [logs]);

    const addPulse = (startX, startY, endX, endY, color, duration, callback) => {
        const id = pulseIdCounter.current++;
        setPulses(prev => [...prev, { id, startX, startY, endX, endY, color, duration, callback }]);
        return id;
    };

    const triggerReplicationAnimation = () => {
        setNodes(prev => prev.map(n => n.port === activeMasterPort ? { ...n, flash: true } : n));
        setTimeout(() => setNodes(prev => prev.map(n => n.port === activeMasterPort ? { ...n, flash: false } : n)), 200);

        const followers = nodes.filter(n => n.port !== activeMasterPort);
        followers.forEach((follower, index) => {
            if (follower.status === 'offline') return; 
            const followerX = ((index + 1) / (followers.length + 1)) * 100;
            addPulse('50%', '25%', `${followerX}%`, '70%', '#22c55e', 0.5, () => {
                setNodes(prev => prev.map(n => n.port === follower.port ? { ...n, flash: true } : n));
                setTimeout(() => setNodes(prev => prev.map(n => n.port === follower.port ? { ...n, flash: false } : n)), 200);
            });
        });
    };

    const handleSend = (e) => {
        e.preventDefault();
        if (!input.trim() || !connected) return;
        requestStartTime.current = Date.now();
        setLogs(prev => [...prev, {text: `[You]: ${input.trim()}`, type: 'user'}]);

        // Route dynamically to whoever the active master is
        ws.send(JSON.stringify({ type: 'DB_CMD', targetPort: 'master', command: input.trim() }));
        setInput('');

        if (input.trim().toUpperCase().startsWith('SET')) setMetrics(prev => ({ ...prev, writes: prev.writes + 1 }));
        else setMetrics(prev => ({ ...prev, reads: prev.reads + 1 }));

        addPulse('50%', '95%', '50%', '25%', '#3b82f6', 0.4);
    };

    const sendInfraCommand = (containerName, currentStatus) => {
        if (!connected) return;
        ws.send(JSON.stringify({ type: 'INFRA_CMD', container: containerName, action: currentStatus === 'online' ? 'stop' : 'start' }));
    };

    const renderLogLine = (log, i) => {
        let color = "text-green-400";
        if (log.type === 'user') color = "text-blue-400 font-bold";
        if (log.type === 'system') color = "text-slate-400";
        if (log.type === 'election') color = "text-yellow-400 font-bold bg-yellow-900/20";
        if (log.type === 'infra') color = "text-pink-400";
        if (log.text.includes('DEAD') || log.text.includes('REFUSED') || log.text.includes('FATAL')) color = "text-red-500 font-bold bg-red-900/20";
        
        return <div key={i} className={`${color} py-[2px] px-1 rounded`}>{log.text}</div>;
    };

    const renderSidebar = () => {
        if (selectedPort === null) return null;
        const node = nodes.find(n => n.port === selectedPort);
        if (!node) return null; 
        const isMaster = node.port === activeMasterPort;
        const ramData = memoryData[node.port] || 'Fetching data from C++...';
        
        return (
            <div className="absolute top-0 right-0 h-full w-96 bg-slate-900 border-l border-slate-700 shadow-2xl p-6 z-50 overflow-y-auto">
                <button onClick={(e) => { e.stopPropagation(); setSelectedPort(null); }} className="absolute top-4 right-4 text-slate-400 hover:text-white bg-slate-800 p-2 rounded-full"><X size={20} /></button>
                <h3 className="text-xl font-bold mb-6 flex items-center gap-2">
                    {isMaster ? <Crown className="text-yellow-400" /> : <Server className="text-purple-400" />}
                    {isMaster ? 'Active Master' : `Follower Node`}
                </h3>
                <div className="space-y-6">
                    <div className="bg-slate-950 p-4 rounded-lg border border-slate-800 text-sm">
                        <div className="flex justify-between mb-2"> <span className="text-slate-500">Container</span> <span className="font-mono text-blue-300">{node.container}</span> </div>
                        <div className="flex justify-between mb-2"> <span className="text-slate-500">Status</span> <span className={`font-bold uppercase ${node.status === 'online' ? 'text-green-400' : 'text-red-400'}`}>{node.status}</span> </div>
                        <div className="flex justify-between"> <span className="text-slate-500">Physical Port</span> <span className="font-mono">{node.port}</span> </div>
                    </div>

                    <button onClick={() => sendInfraCommand(node.container, node.status)}
                        className={`w-full py-3 rounded-lg font-bold flex items-center justify-center gap-2 transition-colors ${node.status === 'online' ? 'bg-red-500/20 text-red-400 hover:bg-red-500/30' : 'bg-green-500/20 text-green-400 hover:bg-green-500/30'}`} >
                        {node.status === 'online' ? <><Power size={18}/> Kill Container</> : <><RefreshCw size={18}/> Restart Container</>}
                    </button>

                    <div className="bg-slate-950 p-4 rounded-lg border border-slate-800 text-sm">
                        <div className="flex justify-between items-center mb-2 pb-2 border-b border-slate-800">
                            <span className="text-slate-400 font-bold flex items-center gap-2"><DatabaseZap size={16}/> C++ RAM Content</span>
                            <button onClick={(e) => { e.stopPropagation(); fetchMemoryForSelected(); }} className="text-blue-400 hover:text-white" title="Refresh Memory"><RefreshCw size={14}/></button>
                        </div>
                        <pre className="text-green-400 font-mono whitespace-pre-wrap mt-2 overflow-x-auto text-xs">
                            {node.status === 'online' ? ramData : <span className="text-red-500">RAM Wiped (Power Loss)</span>}
                        </pre>
                    </div>
                </div>
            </div>
        );
    };

    const activeMasterNode = nodes.find(n => n.port === activeMasterPort) || nodes[0];
    const followerNodes = nodes.filter(n => n.port !== activeMasterPort);

    return (
        <div className="h-screen w-screen bg-slate-950 text-white p-4 font-sans flex items-center justify-center overflow-hidden">
            <div className="w-full h-full grid grid-cols-1 lg:grid-cols-4 gap-6 relative">
                <div className="flex flex-col gap-6 lg:col-span-1 h-full min-h-0">
                    <div className="bg-slate-900 rounded-xl p-4 shadow-2xl border border-slate-800 shrink-0">
                        <div className="flex items-center gap-2 mb-4 pb-2 border-b border-slate-800"><BarChart className="text-yellow-500" size={20} /><h2 className="font-bold text-yellow-500">Sentinel Telemetry</h2></div>
                        <div className="grid grid-cols-2 gap-3 text-sm">
                            <div className="bg-slate-950 p-3 rounded border border-slate-800"><span className="text-slate-500 block">SET cmds</span><span className="font-mono font-bold text-lg">{metrics.writes}</span></div>
                            <div className="bg-slate-950 p-3 rounded border border-slate-800"><span className="text-slate-500 block">GET cmds</span><span className="font-mono font-bold text-lg">{metrics.reads}</span></div>
                            <div className="bg-slate-950 p-3 rounded border border-slate-800 col-span-2"><span className="text-slate-500 block">Round-trip latency</span><span className="font-mono font-bold text-blue-400 text-lg">{metrics.latency} ms</span></div>
                        </div>
                    </div>
                    <div className="bg-[#0A0A0A] rounded-xl border border-slate-800 flex flex-col flex-1 shadow-2xl relative overflow-hidden min-h-0">
                        <div className="p-3 border-b border-slate-800 bg-slate-900/50 flex justify-between font-bold text-green-500 shrink-0"><Terminal size={18}/> Live Terminal Logs</div>
                        
                        {/* Perfect scrolling terminal that handles infinite logs without breaking the screen */}
                        <div className="flex-1 overflow-y-auto p-4 space-y-1 font-mono text-xs break-words">
                            {logs.map((log, i) => renderLogLine(log, i))}
                            <div ref={logsEndRef} className="h-2 w-full" />
                        </div>

                        <form onSubmit={handleSend} className="flex p-2 bg-slate-900 border-t border-slate-800 shrink-0"><input type="text" value={input} onChange={(e) => setInput(e.target.value)} className="flex-1 bg-transparent outline-none font-mono text-green-400 px-2 text-sm" placeholder={connected ? "SET key value" : "Offline..."} disabled={!connected} autoFocus /><button type="submit" disabled={!connected || !input} className="text-green-500 hover:text-green-400 px-2"><Zap size={18}/></button></form>
                    </div>
                </div>

                <div className="lg:col-span-3 bg-slate-900 rounded-xl shadow-2xl border border-slate-800 relative overflow-hidden h-full flex flex-col">
                    <div className="p-6 border-b border-slate-800 bg-slate-900/80 backdrop-blur-sm z-10 flex justify-between items-center"><h2 className="text-xl font-bold flex items-center gap-3"><Activity className="text-blue-500" /> Sentinel-Orchestrated Cluster</h2><span className="font-mono text-xs text-slate-500 bg-slate-950 px-3 py-1 rounded-lg border border-slate-800">Dynamic Failover Active</span></div>
                    <div className="flex-1 relative w-full h-full bg-[#0A0A0A]">
                        <svg className="absolute inset-0 w-full h-full pointer-events-none z-0">
                            {followerNodes.map((f, i) => (<line key={f.id} x1="50%" y1="25%" x2={`${((i + 1) / (followerNodes.length + 1)) * 100}%`} y2="70%" stroke={f.status === 'online' ? "#334155" : "#450a0a"} strokeWidth="2" strokeDasharray="5,5" />))} 
                            <line x1="50%" y1="95%" x2="50%" y2="25%" stroke="#1e293b" strokeWidth="2" /> 
                        </svg>
                        
                        {pulses.map(p => <Pulse key={p.id} {...p} onComplete={() => setPulses(prev => prev.filter(pulse => pulse.id !== p.id))} />)}
                        
                        {/* Dynamic Master Position */}
                        <div onClick={(e) => { e.stopPropagation(); setSelectedPort(activeMasterNode.port); }} className="absolute top-[25%] left-[50%] -translate-x-1/2 -translate-y-1/2 z-30 cursor-pointer group">
                            <div className={`flex items-center justify-center w-24 h-24 rounded-2xl border-4 transition-all ${activeMasterNode.status === 'online' ? 'border-yellow-500 bg-yellow-500/10 shadow-[0_0_20px_rgba(234,179,8,0.3)] hover:bg-yellow-500/20' : 'border-red-500 bg-red-500/10'} ${activeMasterNode.flash ? 'scale-110 shadow-[0_0_40px_rgba(234,179,8,0.6)] border-yellow-300' : ''}`}><Crown size={40} className={activeMasterNode.status === 'online' ? 'text-yellow-400' : 'text-red-400'} /></div>
                            <div className="absolute mt-2 left-1/2 -translate-x-1/2 font-bold text-sm bg-slate-900 px-3 py-1 rounded border border-slate-700 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap">{activeMasterNode.container} (Master)</div>
                        </div>
                        
                        {/* Dynamic Follower Positions */}
                        {followerNodes.map((f, i) => (
                            <div key={f.id} onClick={(e) => { e.stopPropagation(); setSelectedPort(f.port); }} className="absolute top-[70%] z-30 cursor-pointer group" style={{ left: `${((i + 1) / (followerNodes.length + 1)) * 100}%`, transform: 'translate(-50%, -50%)' }}>
                                <div className={`flex items-center justify-center w-20 h-20 rounded-full border-4 transition-all ${f.status === 'online' ? 'border-purple-500 bg-purple-500/10 hover:bg-purple-500/20' : 'border-red-900 bg-red-900/20 opacity-50'} ${f.flash ? 'scale-110 shadow-[0_0_30px_rgba(168,85,247,0.8)] border-purple-300 bg-purple-400/30' : ''}`}><Server size={32} className={f.status === 'online' ? 'text-purple-400' : 'text-red-700'} /></div>
                                <div className="absolute mt-2 left-1/2 -translate-x-1/2 font-bold text-xs bg-slate-900 px-3 py-1 rounded border border-slate-700 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap">{f.container}</div>
                            </div>
                        ))}
                    </div>
                    {renderSidebar()}
                </div>
            </div>
        </div>
    );
}


