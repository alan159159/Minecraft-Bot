class Commands {
  constructor(bot, botInstance) {
    this.bot = bot;
    this.botInstance = botInstance;
  }

  async handleCommand(username, message) {
    const args = message.slice(1).split(' ');
    const command = args[0].toLowerCase();

    try {
      switch (command) {
        // Navigation commands
        case 'come':
          await this.comeToPlayer(username);
          break;
        case 'follow':
          await this.followPlayer(username);
          break;
        case 'stop':
          this.stopFollowing();
          break;
        case 'goto':
          await this.goToCoordinates(args);
          break;

        // Waypoint commands
        case 'savewaypoint':
          this.saveWaypoint(args);
          break;
        case 'waypoint':
          await this.goToWaypoint(args);
          break;
        case 'deletewaypoint':
          this.deleteWaypoint(args);
          break;
        case 'listwaypoints':
          this.listWaypoints();
          break;

        // Mining commands
        case 'mine':
          await this.startMining(args);
          break;
        case 'stopmining':
          this.stopMining();
          break;
        case 'setchest':
          this.setMiningChest();
          break;

        // Task commands
        case 'collect':
          await this.collectItems();
          break;
        case 'hunt':
          await this.huntAnimals();
          break;
        case 'guard':
          await this.startGuarding(args);
          break;
        case 'farm':
          await this.farmCrops();
          break;
        case 'tunnel':
          await this.startTunnelMining();
          break;

        // Autonomous behavior
        case 'auto':
          this.toggleAutonomous(args);
          break;

        // Inventory commands
        case 'inv':
        case 'inventory':
          this.showInventory();
          break;
        case 'toss':
          await this.tossItem(args);
          break;
        case 'equip':
          await this.equipItem(args);
          break;

        // Info commands
        case 'pos':
        case 'position':
          this.showPosition();
          break;
        case 'health':
        case 'status':
          this.showStatus();
          break;
        case 'where':
          this.whereAreYou();
          break;

        // Utility commands
        case 'help':
          this.showHelp();
          break;
        case 'eat':
          await this.eat();
          break;
        case 'look':
          await this.lookAtPlayer(args[1] || username);
          break;

        default:
          this.bot.chat('Unknown command. Type !help for commands.');
      }
    } catch (err) {
      console.error(`Error executing command ${command}:`, err);
      this.bot.chat(`Error: ${err.message}`);
    }
  }

  // === Navigation Command Implementations ===

  async comeToPlayer(username) {
    if (username === 'WebInterface') {
      const closestPlayer = this.findClosestPlayer();
      
      if (!closestPlayer) {
        this.bot.chat('No players nearby');
        return;
      }
      
      username = closestPlayer.username;
    }
    
    await this.botInstance.navigation.comeToPlayer(username);
  }

  async followPlayer(username) {
    if (username === 'WebInterface') {
      const closestPlayer = this.findClosestPlayer();
      
      if (!closestPlayer) {
        this.bot.chat('No players nearby to follow');
        return;
      }
      
      username = closestPlayer.username;
    }
    
    this.bot.chat(`Following ${username}`);
    await this.botInstance.navigation.followPlayer(username);
  }

  findClosestPlayer() {
    const players = Object.keys(this.bot.players)
      .filter(name => name !== this.bot.username)
      .map(name => {
        const player = this.bot.players[name];
        if (!player.entity) return null;
        
        const distance = player.entity.position.distanceTo(this.bot.entity.position);
        return {
          username: name,
          entity: player.entity,
          distance: distance
        };
      })
      .filter(p => p !== null);

    if (players.length === 0) {
      return null;
    }

    players.sort((a, b) => a.distance - b.distance);
    return players[0];
  }

  stopFollowing() {
    this.botInstance.navigation.stopFollowing();
    this.botInstance.taskManager.stopCurrentTask();
    this.bot.chat('Stopped');
  }

  async goToCoordinates(args) {
    if (args.length < 4) {
      this.bot.chat('Usage: !goto <x> <y> <z>');
      return;
    }

    const x = parseInt(args[1]);
    const y = parseInt(args[2]);
    const z = parseInt(args[3]);

    if (isNaN(x) || isNaN(y) || isNaN(z)) {
      this.bot.chat('Invalid coordinates');
      return;
    }

    await this.botInstance.navigation.goToCoordinates(x, y, z);
  }

  // === Waypoint Command Implementations ===

  saveWaypoint(args) {
    if (args.length < 2) {
      this.bot.chat('Usage: !savewaypoint <n>');
      return;
    }

    const name = args[1].toLowerCase();
    const pos = this.bot.entity.position;
    
    this.botInstance.waypoints.saveWaypoint(name, {
      x: Math.floor(pos.x),
      y: Math.floor(pos.y),
      z: Math.floor(pos.z)
    });

    this.bot.chat(`Waypoint '${name}' saved`);
  }

  async goToWaypoint(args) {
    if (args.length < 2) {
      this.bot.chat('Usage: !waypoint <n>');
      return;
    }

    const name = args[1].toLowerCase();
    const waypoint = this.botInstance.waypoints.getWaypoint(name);

    if (!waypoint) {
      this.bot.chat(`Waypoint '${name}' not found`);
      return;
    }

    await this.botInstance.navigation.goToCoordinates(waypoint.x, waypoint.y, waypoint.z);
  }

  deleteWaypoint(args) {
    if (args.length < 2) {
      this.bot.chat('Usage: !deletewaypoint <n>');
      return;
    }

    const name = args[1].toLowerCase();
    this.botInstance.waypoints.deleteWaypoint(name);
    this.bot.chat(`Waypoint '${name}' deleted`);
  }

  listWaypoints() {
    const waypoints = this.botInstance.waypoints.listWaypoints();
    if (waypoints.length === 0) {
      this.bot.chat('No waypoints saved');
      return;
    }

    this.bot.chat('Saved waypoints:');
    waypoints.forEach(wp => {
      this.bot.chat(`  ${wp.name}: ${wp.x}, ${wp.y}, ${wp.z}`);
    });
  }

  // === Mining Command Implementations ===

  async startMining(args) {
    const blockName = args[1] || 'stone';
    
    if (this.botInstance.enhancedMining) {
      await this.botInstance.enhancedMining.startMining(blockName);
    } else {
      await this.botInstance.taskManager.startMining(blockName);
    }
  }

  stopMining() {
    if (this.botInstance.enhancedMining && this.botInstance.enhancedMining.miningActive) {
      this.botInstance.enhancedMining.stopMining();
    } else {
      this.botInstance.taskManager.stopCurrentTask();
    }
    this.bot.chat('Mining stopped');
  }

  setMiningChest() {
    if (!this.botInstance.enhancedMining) {
      this.bot.chat('Enhanced mining not available');
      return;
    }

    const pos = this.bot.entity.position;
    this.botInstance.enhancedMining.setDepositChest({
      x: Math.floor(pos.x),
      y: Math.floor(pos.y),
      z: Math.floor(pos.z)
    });
  }

  // === Task Command Implementations ===

  async collectItems() {
    await this.botInstance.taskManager.collectNearbyItems();
  }

  async huntAnimals() {
    await this.botInstance.taskManager.huntNearbyAnimals();
  }

  async startGuarding(args) {
    const range = args[1] ? parseInt(args[1]) : 16;
    await this.botInstance.taskManager.startGuarding(range);
  }

  async farmCrops() {
    await this.botInstance.taskManager.startFarming(this.botInstance.waypoints);
  }

  async startTunnelMining() {
    await this.botInstance.taskManager.startTunnelMining();
  }

  // === Autonomous Behavior ===

  toggleAutonomous(args) {
    if (args.length < 2) {
      this.bot.chat('Usage: !auto <on|off>');
      return;
    }

    const state = args[1].toLowerCase();
    
    if (state === 'on') {
      this.botInstance.autonomousBehavior.start();
      this.bot.chat('Autonomous mode enabled');
    } else if (state === 'off') {
      this.botInstance.autonomousBehavior.stop();
      this.bot.chat('Autonomous mode disabled');
    } else {
      this.bot.chat('Usage: !auto <on|off>');
    }
  }

  // === Inventory Command Implementations ===

  showInventory() {
    const items = this.bot.inventory.items();
    
    if (items.length === 0) {
      this.bot.chat('Inventory is empty');
      return;
    }

    this.bot.chat('Inventory:');
    const itemCounts = {};
    
    items.forEach(item => {
      if (itemCounts[item.name]) {
        itemCounts[item.name] += item.count;
      } else {
        itemCounts[item.name] = item.count;
      }
    });

    Object.entries(itemCounts).forEach(([name, count]) => {
      this.bot.chat(`  ${name}: ${count}`);
    });
  }

  async tossItem(args) {
    if (args.length < 2) {
      this.bot.chat('Usage: !toss <item_name> [amount]');
      return;
    }

    const itemName = args[1].toLowerCase();
    const amount = args[2] ? parseInt(args[2]) : null;

    const item = this.bot.inventory.items().find(i => 
      i.name.toLowerCase().includes(itemName)
    );

    if (!item) {
      this.bot.chat(`Don't have any ${itemName}`);
      return;
    }

    const tossAmount = amount || item.count;
    await this.bot.toss(item.type, null, tossAmount);
    this.bot.chat(`Tossed ${tossAmount} ${item.name}`);
  }

  async equipItem(args) {
    if (args.length < 2) {
      this.bot.chat('Usage: !equip <item_name>');
      return;
    }

    const itemName = args.slice(1).join(' ').toLowerCase();
    const item = this.bot.inventory.items().find(i => 
      i.name.toLowerCase().includes(itemName)
    );

    if (!item) {
      this.bot.chat(`Don't have ${itemName}`);
      return;
    }

    const destination = item.name.includes('helmet') ? 'head' :
                       item.name.includes('chestplate') ? 'torso' :
                       item.name.includes('leggings') ? 'legs' :
                       item.name.includes('boots') ? 'feet' : 'hand';

    await this.bot.equip(item, destination);
    this.bot.chat(`Equipped ${item.name}`);
  }

  // === Info Command Implementations ===

  showPosition() {
    const pos = this.bot.entity.position;
    this.bot.chat(`Position: ${Math.floor(pos.x)}, ${Math.floor(pos.y)}, ${Math.floor(pos.z)}`);
  }

  showStatus() {
    this.bot.chat(`Health: ${this.bot.health}/20, Food: ${this.bot.food}/20`);
  }

  whereAreYou() {
    const pos = this.bot.entity.position;
    const dimension = this.bot.game.dimension;
    this.bot.chat(`I'm at ${Math.floor(pos.x)}, ${Math.floor(pos.y)}, ${Math.floor(pos.z)} in ${dimension}`);
  }

  // === Utility Command Implementations ===

  showHelp() {
    const helpText = [
      '=== Bot Commands ===',
      'Navigation: !come, !follow, !stop, !goto <x> <y> <z>',
      'Waypoints: !savewaypoint <n>, !waypoint <n>, !deletewaypoint <n>',
      'Mining: !mine [block_name], !stopmining, !setchest, !tunnel',
      'Tasks: !collect, !hunt, !guard [range], !farm',
      'Autonomous: !auto <on|off>',
      'Inventory: !inv, !toss <item>, !equip <item>',
      'Info: !pos, !health, !where',
      'Other: !eat, !look [player]'
    ];

    helpText.forEach(line => this.bot.chat(line));
  }

  async eat() {
    const foodItems = ['cooked_beef', 'cooked_porkchop', 'cooked_chicken', 'bread', 'apple', 'carrot', 'potato', 'cooked_mutton', 'cooked_salmon', 'cooked_cod'];
    
    for (const foodName of foodItems) {
      const food = this.bot.inventory.items().find(item => item.name === foodName);
      if (food) {
        try {
          await this.bot.equip(food, 'hand');
          await this.bot.consume();
          return;
        } catch (err) {
          console.error('Error eating:', err);
        }
      }
    }
    
    this.bot.chat('I need food');
  }

  async lookAtPlayer(username) {
    const player = this.bot.players[username];
    if (!player || !player.entity) {
      this.bot.chat('Cannot see that player');
      return;
    }

    await this.bot.lookAt(player.entity.position.offset(0, player.entity.height, 0));
  }
}

module.exports = Commands;