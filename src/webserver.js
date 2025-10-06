const express = require('express');
const cors = require('cors');
const path = require('path');
const WebSocket = require('ws');

class WebServer {
  constructor(botInstance) {
    this.botInstance = botInstance;
    this.app = express();
    this.port = parseInt(process.env.WEB_PORT) || 3000;
    this.server = null;
    this.wss = null;
    this.clients = new Set();
  }

  setupRoutes() {
    this.app.use(cors());
    this.app.use(express.json());
    this.app.use(express.static(path.join(__dirname, '../web')));

    this.app.get('/health', (req, res) => {
      res.json({ status: 'ok' });
    });

    this.app.get('/api/status', (req, res) => {
      const bot = this.botInstance.bot;
      if (!bot || !bot.entity) {
        return res.json({ connected: false });
      }
      res.json({
        connected: true,
        username: bot.username,
        position: this.botInstance.state.position,
        health: this.botInstance.state.health,
        food: this.botInstance.state.food,
        status: this.botInstance.state.status,
        currentTask: this.botInstance.state.currentTask,
        isStuck: this.botInstance.state.isStuck
      });
    });

    this.app.get('/api/inventory', (req, res) => {
      res.json(this.botInstance.state.inventory);
    });

    this.app.get('/api/equipment', (req, res) => {
      try {
        const bot = this.botInstance.bot;
        if (!bot || !bot.inventory) {
          return res.json({});
        }

        const equipment = {
          helmet: bot.inventory.slots[5] ? bot.inventory.slots[5].name : null,
          chestplate: bot.inventory.slots[6] ? bot.inventory.slots[6].name : null,
          leggings: bot.inventory.slots[7] ? bot.inventory.slots[7].name : null,
          boots: bot.inventory.slots[8] ? bot.inventory.slots[8].name : null,
          mainHand: bot.inventory.slots[bot.quickBarSlot + 36] ? bot.inventory.slots[bot.quickBarSlot + 36].name : null,
          offHand: bot.inventory.slots[45] ? bot.inventory.slots[45].name : null
        };

        res.json(equipment);
      } catch (err) {
        console.error('Error getting equipment:', err);
        res.json({});
      }
    });

    this.app.get('/api/waypoints', (req, res) => {
      const waypoints = this.botInstance.waypoints.waypoints || {};
      res.json(waypoints);
    });

    // FIXED: Properly handle commands from web interface
    this.app.post('/api/command', (req, res) => {
      const { command } = req.body;
      if (!command) {
        return res.status(400).json({ error: 'Command required' });
      }

      try {
        const bot = this.botInstance.bot;
        if (!bot) {
          return res.status(500).json({ error: 'Bot not connected' });
        }

        // Add ! prefix if not present
        const formattedCommand = command.startsWith('!') ? command : '!' + command;
        
        console.log(`Command from WebInterface: ${command}`);
        
        // Send command through command handler
        this.botInstance.commands.handleCommand('WebInterface', formattedCommand);
        
        res.json({ success: true, command: formattedCommand });
      } catch (err) {
        console.error('Command error:', err);
        res.status(500).json({ error: err.message });
      }
    });

    this.app.post('/api/waypoint', async (req, res) => {
      const { name, x, y, z } = req.body;
      if (!name || x === undefined || y === undefined || z === undefined) {
        return res.status(400).json({ error: 'Name and coordinates required' });
      }

      try {
        this.botInstance.waypoints.saveWaypoint(name, { x, y, z });
        res.json({ success: true });
      } catch (err) {
        res.status(500).json({ error: err.message });
      }
    });

    this.app.delete('/api/waypoint/:name', async (req, res) => {
      const { name } = req.params;
      try {
        this.botInstance.waypoints.deleteWaypoint(name);
        res.json({ success: true });
      } catch (err) {
        res.status(500).json({ error: err.message });
      }
    });
  }

  setupWebSocket() {
    this.wss = new WebSocket.Server({ server: this.server });
    
    this.wss.on('connection', (ws) => {
      console.log('WebSocket client connected');
      this.clients.add(ws);

      ws.on('close', () => {
        console.log('WebSocket client disconnected');
        this.clients.delete(ws);
      });

      ws.on('error', (err) => {
        console.error('WebSocket error:', err);
        this.clients.delete(ws);
      });
    });

    // Send state updates every 2 seconds
    setInterval(() => {
      if (this.clients.size > 0) {
        const state = {
          type: 'state_update',
          data: {
            position: this.botInstance.state.position,
            health: this.botInstance.state.health,
            food: this.botInstance.state.food,
            status: this.botInstance.state.status,
            currentTask: this.botInstance.state.currentTask,
            isStuck: this.botInstance.state.isStuck
          }
        };
        this.broadcast(JSON.stringify(state));
      }
    }, 2000);
  }

  broadcast(message) {
    this.clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    });
  }

  async start() {
    this.setupRoutes();
    this.server = this.app.listen(this.port, () => {
      console.log(`Web interface running on http://localhost:${this.port}`);
    });
    this.setupWebSocket();
  }

  stop() {
    if (this.wss) {
      this.wss.close();
    }
    if (this.server) {
      this.server.close();
    }
  }
}

module.exports = WebServer;