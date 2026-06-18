
const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const net = require('net');
// Add 'spawn' to the require list so we can hook into OS streams
const { exec, spawn } = require('child_process');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// --- CLUSTER SENTINEL STATE ---
let activeMasterPort = 8001; 
const clusterNodes = [8001, 8002, 8003];
let isElectionRunning = false;

// Broadcast helper for real-time backend logs
function broadcastLog(message, type = 'SYSTEM_LOG') {
    console.log(message);
    wss.clients.forEach(c => c.send(JSON.stringify({ type: type, message: message })));
}

// --- NEW: PHYSICAL DOCKER LOG HOOK ---
// This streams the raw C++ std::cout directly from Docker into our React UI!
function streamDockerLogs(containerName) {
    const logProcess = spawn('docker', ['logs', '-f', '--tail', '0', containerName]);
    logProcess.stdout.on('data', (data) => {
        const lines = data.toString().split('\n').filter(l => l.trim() !== '');
        lines.forEach(line => {
            broadcastLog(`[C++] [${containerName}] ${line}`, 'SYSTEM_LOG');
        });
    });
}

// Start listening to the C++ streams right away
streamDockerLogs('db_master');
streamDockerLogs('db_follower_1');
streamDockerLogs('db_follower_2');

// 💓 THE HEARTBEAT (Runs every 4 seconds)
setInterval(() => {
    if (isElectionRunning) return;

    const pingClient = new net.Socket();
    pingClient.setTimeout(1500);

    // Try to open a physical TCP connection to the active master
    pingClient.connect(activeMasterPort, '127.0.0.1', () => {
        broadcastLog(`[Backend Sentinel] 💓 Pinged Master on Port ${activeMasterPort} - STATUS: ALIVE`);
        pingClient.destroy();
    });

    pingClient.on('error', handleMasterFailure);
    pingClient.on('timeout', handleMasterFailure);

    function handleMasterFailure() {
        pingClient.destroy();
        broadcastLog(`[Backend Sentinel] 🚨 ALERT! Connection to Master (${activeMasterPort}) REFUSED!`);
        runElection();
    }
}, 4000);

// ⚡ THE ELECTION PROTOCOL
function runElection() {
    if (isElectionRunning) return;
    isElectionRunning = true;
    broadcastLog(`[Backend Sentinel] ⚖️ Initiating Emergency Election Protocol...`, 'ELECTION_LOG');
    
    // Find surviving nodes
    const candidates = clusterNodes.filter(p => p !== activeMasterPort);
    
    // Test Candidate 1
    const test1 = new net.Socket();
    test1.connect(candidates[0], '127.0.0.1', () => {
        promoteNode(candidates[0]);
        test1.destroy();
    });
    
    test1.on('error', () => {
        broadcastLog(`[Backend Sentinel] Candidate Port ${candidates[0]} is offline. Trying next...`, 'ELECTION_LOG');
        // Test Candidate 2
        const test2 = new net.Socket();
        test2.connect(candidates[1], '127.0.0.1', () => {
            promoteNode(candidates[1]);
            test2.destroy();
        });
        test2.on('error', () => {
            broadcastLog(`[Backend Sentinel] 💀 FATAL: Entire cluster is down!`, 'ELECTION_LOG');
            isElectionRunning = false;
        });
    });

    function promoteNode(newPort) {
        // --- NEW: Physically tell the C++ Node it is the Master ---
        const promoteClient = new net.Socket();
        promoteClient.connect(newPort, '127.0.0.1', () => {
            promoteClient.write('PROMOTE\n');
        });
        promoteClient.on('data', () => {
            promoteClient.destroy();
            activeMasterPort = newPort;
            broadcastLog(`[Backend Sentinel] 👑 ELECTION WON! Port ${newPort} explicitly PROMOTED in C++ RAM!`, 'ELECTION_LOG');
            
            // Tell the React UI to update its visual layout
            wss.clients.forEach(c => c.send(JSON.stringify({ type: 'NEW_MASTER', port: newPort })));
            isElectionRunning = false;
        });
        promoteClient.on('error', () => { promoteClient.destroy(); isElectionRunning = false; });
    }
}

// --- WEBSOCKET LISTENER ---
wss.on('connection', (ws) => {
    // Tell a newly connected UI who the master currently is
    ws.send(JSON.stringify({ type: 'NEW_MASTER', port: activeMasterPort }));

    ws.on('message', (message) => {
        const data = JSON.parse(message.toString());

        if (data.type === 'DB_CMD') {
            // Dynamic Routing: If UI says 'master', route to whoever won the election!
            const targetPort = data.targetPort === 'master' ? activeMasterPort : data.targetPort;
            
            const tempClient = new net.Socket();
            tempClient.connect(targetPort, '127.0.0.1', () => tempClient.write(data.command + '\n'));

            tempClient.on('data', (d) => {
                ws.send(JSON.stringify({ type: 'DB_REPLY', reply: d.toString().trim(), command: data.command, port: targetPort }));
                tempClient.destroy();
            });
            tempClient.on('error', () => {
                ws.send(JSON.stringify({ type: 'DB_REPLY', reply: `ERROR: Node Offline`, command: data.command, port: targetPort }));
                tempClient.destroy();
            });
        
        } else if (data.type === 'INFRA_CMD') {
            exec(`docker ${data.action} ${data.container}`, (error) => {
                if (!error) ws.send(JSON.stringify({ type: 'INFRA_STATUS', container: data.container, status: data.action === 'stop' ? 'offline' : 'online' }));
            });
        }
    });
});

server.listen(3000, () => console.log('🚀 Advanced Sentinel Bridge running on port 3000'));




