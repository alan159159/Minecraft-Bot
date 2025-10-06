const mineflayer = require('mineflayer');
const { pathfinder, Movements, goals } = require('mineflayer-pathfinder');
const pvp = require('mineflayer-pvp').plugin;
const collectBlock = require('mineflayer-collectblock').plugin;
const Navigation = require('./navigation');
const Commands = require('./commands');
const Waypoints = require('./waypoints');
const TaskManager = require('./taskManager');
const WebServer = require('./webserver');
const AutonomousBehavior = require('./autonomousBehavior');
const EnhancedMining = require('./enhancedMining');

class MinecraftBot {
  constructor() {
    this.bot = null;
    this.navigation = null;
    this.commands = null;
    this.waypoints = null;
    this.taskManager = null;
    this.webserver = null;
    this.autonomousBehavior = null;
    this.enhancedMining = null;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 5;
    
    this.state = {
      position: { x: 0, y: 0, z: 0 },
      health: 20,
      food: 20,
      status: 'disconnected',
      currentTask: null,
      inventory: [],
      isStuck: false
    };
  }

  async start() {
    console.log('Starting Minecraft bot...');
    
    try {
      this.bot = mineflayer.createBot({
        host: process.env.MC_HOST || 'localhost',
        port: parseInt(process.env.MC_PORT) || 25565,
        username: process.env.MC_USERNAME || 'Bot',
        auth: process.env.MC_AUTH || 'microsoft',
        version: process.env.MC_VERSION || false
      });

      this.setupPlugins();
      this.setupEventHandlers();
      
    } catch (err) {
      console.error('Failed to start bot:', err);
      this.scheduleReconnect();
    }
  }

  setupPlugins() {
    this.bot.loadPlugin(pathfinder);
    this.bot.loadPlugin(pvp);
    this.bot.loadPlugin(collectBlock);
    
    // Armor manager removed - not compatible with 1.21.8
    // Use !equip command instead
  }

  setupEventHandlers() {
    this.bot.once('spawn', () => this.onSpawn());
    this.bot.on('chat', (username, message) => this.onChat(username, message));
    this.bot.on('whisper', (username, message) => this.onWhisper(username, message));
    this.bot.on('kicked', (reason) => this.onKicked(reason));
    this.bot.on('error', (err) => this.onError(err));
    this.bot.on('end', () => this.onEnd());
    this.bot.on('health', () => this.onHealthChange());
    this.bot.on('physicsTick', () => this.onPhysicsTick());
    this.bot.on('entityHurt', (entity) => this.onEntityHurt(entity));
  }

  onSpawn() {
    console.log('Bot spawned in game!');
    this.state.status = 'connected';
    this.reconnectAttempts = 0;
    
    // Initialize modules AFTER spawn when bot is fully ready
    this.initializeModules();
    
    try {
      this.bot.chat('Hello! I\'m online and ready to help!');
    } catch (err) {
      console.error('Chat error on spawn:', err);
    }
    
    this.startStateUpdates();
    
    if (this.autonomousBehavior) {
      this.autonomousBehavior.start();
    }
  }

  initializeModules() {
    try {
      // Setup pathfinding
      const mcData = require('minecraft-data')(this.bot.version);
      const defaultMove = new Movements(this.bot, mcData);
      defaultMove.canDig = true;
      defaultMove.allow1by1towers = true;
      defaultMove.scaffoldingBlocks = [];
      this.bot.pathfinder.setMovements(defaultMove);

      // Initialize all modules
      this.waypoints = new Waypoints();
      this.navigation = new Navigation(this.bot, this);
      this.taskManager = new TaskManager(this.bot, this);
      this.commands = new Commands(this.bot, this);
      this.autonomousBehavior = new AutonomousBehavior(this.bot, this);
      this.enhancedMining = new EnhancedMining(this.bot, this);
      
      // Start web server only once
      if (!this.webserver) {
        this.webserver = new WebServer(this);
        this.webserver.start();
      }
      
      console.log('All modules initialized successfully');
    } catch (err) {
      console.error('Error initializing modules:', err);
    }
  }

  onChat(username, message) {
    if (username === this.bot.username) return;
    
    console.log(`[Chat] ${username}: ${message}`);
    
    try {
      if (message.startsWith('!')) {
        this.commands.handleCommand(username, message);
      }
    } catch (err) {
      console.error('Error handling chat command:', err);
      try {
        this.bot.chat('Sorry, I encountered an error processing that command.');
      } catch (chatErr) {
        console.error('Could not send error message:', chatErr);
      }
    }
  }

  onWhisper(username, message) {
    console.log(`[Whisper] ${username}: ${message}`);
    
    try {
      if (message.startsWith('!')) {
        this.commands.handleCommand(username, message);
      }
    } catch (err) {
      console.error('Error handling whisper command:', err);
    }
  }

  onKicked(reason) {
    console.log('Bot was kicked:', reason);
    this.state.status = 'kicked';
    this.scheduleReconnect();
  }

  onError(err) {
    console.error('Bot error:', err);
    
    // Don't spam logs with armor manager errors
    if (err.message && err.message.includes('findItemOrBlockById')) {
      return;
    }
    
    if (err.code === 'ECONNREFUSED') {
      console.log('Connection refused. Server might be down.');
      this.scheduleReconnect();
    }
  }

  onEnd() {
    console.log('Bot disconnected');
    this.state.status = 'disconnected';
    
    if (this.autonomousBehavior) {
      this.autonomousBehavior.stop();
    }
    
    this.scheduleReconnect();
  }

  onHealthChange() {
    this.state.health = this.bot.health;
    this.state.food = this.bot.food;
    
    if (this.bot.health < 10) {
      console.log(`Warning: Health low (${this.bot.health}/20)`);
    }
  }

  onPhysicsTick() {
    if (!this.bot || !this.bot.entity) return;
    
    const pos = this.bot.entity.position;
    this.state.position = {
      x: Math.floor(pos.x),
      y: Math.floor(pos.y),
      z: Math.floor(pos.z)
    };
  }

  onEntityHurt(entity) {
    if (entity === this.bot.entity) {
      console.log('Bot took damage!');
    }
  }

  startStateUpdates() {
    setInterval(() => {
      this.updateInventoryState();
    }, 2000);
  }

  updateInventoryState() {
    if (!this.bot) return;
    
    try {
      const items = this.bot.inventory.items();
      this.state.inventory = items.map(item => ({
        name: item.name,
        count: item.count,
        slot: item.slot
      }));
    } catch (err) {
      // Silently handle inventory update errors
    }
  }

  scheduleReconnect() {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.log('Max reconnect attempts reached. Stopping.');
      return;
    }

    this.reconnectAttempts++;
    const delay = Math.min(5000 * this.reconnectAttempts, 30000);
    
    console.log(`Reconnecting in ${delay/1000} seconds (attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts})...`);
    
    setTimeout(() => {
      this.start();
    }, delay);
  }

  stop() {
    console.log('Stopping bot...');
    
    if (this.autonomousBehavior) {
      this.autonomousBehavior.stop();
    }
    
    if (this.enhancedMining && this.enhancedMining.miningActive) {
      this.enhancedMining.stopMining();
    }
    
    if (this.webserver) {
      this.webserver.stop();
    }
    
    if (this.bot) {
      this.bot.quit();
    }
  }
}

// Create and start bot
const bot = new MinecraftBot();
bot.start();

// Handle graceful shutdown
process.on('SIGINT', () => {
  console.log('\nShutting down...');
  bot.stop();
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\nShutting down...');
  bot.stop();
  process.exit(0);
});

module.exports = MinecraftBot;