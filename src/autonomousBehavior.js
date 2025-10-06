const { goals } = require('mineflayer-pathfinder');

class AutonomousBehavior {
  constructor(bot, botInstance) {
    this.bot = bot;
    this.botInstance = botInstance;
    this.enabled = false;
    this.behaviorInterval = null;
    this.lastAction = null;
  }

  start() {
    if (this.enabled) {
      console.log('Autonomous behavior already running');
      return;
    }

    this.enabled = true;
    console.log('Starting autonomous behavior system...');
    
    this.behaviorInterval = setInterval(() => {
      this.evaluateAndAct();
    }, 5000); // Evaluate every 5 seconds
  }

  stop() {
    this.enabled = false;
    if (this.behaviorInterval) {
      clearInterval(this.behaviorInterval);
      this.behaviorInterval = null;
    }
    console.log('Autonomous behavior stopped');
  }

  async evaluateAndAct() {
    if (!this.enabled || !this.bot || !this.bot.entity) return;

    // CRITICAL: Don't interfere if a manual task is running
    const currentTask = this.botInstance.state.currentTask;
    if (currentTask && currentTask !== 'idle') {
      console.log(`[Autonomous] Skipping - manual task running: ${currentTask}`);
      return;
    }

    // Also check if taskManager has an active task
    if (this.botInstance.taskManager && this.botInstance.taskManager.currentTask) {
      console.log(`[Autonomous] Skipping - task in progress: ${this.botInstance.taskManager.currentTask}`);
      return;
    }

    try {
      const needs = this.evaluateNeeds();
      const action = this.selectAction(needs);
      
      if (action && action !== this.lastAction) {
        console.log(`[Autonomous] Executing: ${action.name} (Priority: ${action.priority})`);
        await this.executeAction(action);
        this.lastAction = action.name;
      }
    } catch (err) {
      console.error('Autonomous behavior error:', err);
    }
  }

  evaluateNeeds() {
    const needs = {
      health: this.bot.health,
      food: this.bot.food,
      nearbyMobs: this.getNearbyHostileMobs(),
      isDark: this.bot.time.timeOfDay > 13000,
      inventoryFull: this.isInventoryFull(),
      hasFood: this.hasFood(),
      inDanger: false
    };

    needs.inDanger = needs.nearbyMobs.length > 0 || needs.health < 10;

    return needs;
  }

  selectAction(needs) {
    const actions = [];

    // Critical: Defend against mobs
    if (needs.nearbyMobs.length > 0) {
      actions.push({ name: 'defend', priority: 100, needs });
    }

    // Critical: Eat if very hungry
    if (needs.food < 10 && needs.hasFood) {
      actions.push({ name: 'eat', priority: 90, needs });
    }

    // Important: Seek shelter at night
    if (needs.isDark && needs.nearbyMobs.length === 0) {
      actions.push({ name: 'seek_shelter', priority: 70, needs });
    }

    // Important: Gather food if hungry
    if (needs.food < 15 && !needs.hasFood) {
      actions.push({ name: 'gather_food', priority: 75, needs });
    }

    // Low priority: Random helpful tasks
    if (actions.length === 0) {
      actions.push({ name: 'random_helpful_task', priority: 15, needs });
    }

    // Sort by priority and return highest
    actions.sort((a, b) => b.priority - a.priority);
    return actions[0];
  }

  async executeAction(action) {
    switch (action.name) {
      case 'defend':
        await this.defendAgainstMobs(action.needs.nearbyMobs);
        break;
      case 'eat':
        await this.tryToEat();
        break;
      case 'seek_shelter':
        await this.seekShelter();
        break;
      case 'gather_food':
        await this.gatherFood();
        break;
      case 'random_helpful_task':
        await this.doRandomTask();
        break;
    }
  }

  // Action implementations

  async defendAgainstMobs(mobs) {
    if (mobs.length === 0) return;

    const weapon = this.bot.inventory.items().find(item => 
      item.name.includes('sword') || item.name.includes('axe')
    );

    if (weapon) {
      try {
        await this.bot.equip(weapon, 'hand');
      } catch (err) {
        console.error('Error equipping weapon:', err);
      }
    }

    const nearest = mobs[0];
    try {
      if (this.bot.pvp) {
        await this.bot.pvp.attack(nearest);
      }
    } catch (err) {
      console.error('Combat error:', err);
    }
  }

  async tryToEat() {
    const foodItems = [
      'cooked_beef', 'cooked_porkchop', 'cooked_chicken', 
      'bread', 'apple', 'carrot', 'potato', 'cooked_mutton'
    ];

    for (const foodName of foodItems) {
      const food = this.bot.inventory.items().find(item => item.name === foodName);
      if (food) {
        try {
          await this.bot.equip(food, 'hand');
          await this.bot.consume();
          return true;
        } catch (err) {
          console.error('Error eating:', err);
        }
      }
    }
    return false;
  }

  async seekShelter() {
    // Check if home waypoint exists
    const homeWaypoint = this.botInstance.waypoints.getWaypoint('home');
    
    if (homeWaypoint) {
      try {
        await this.botInstance.navigation.goToCoordinates(
          homeWaypoint.x,
          homeWaypoint.y,
          homeWaypoint.z
        );
      } catch (err) {
        console.error('Error going to shelter:', err);
      }
    }
  }

  async gatherFood() {
    const animals = ['chicken', 'cow', 'pig', 'sheep'];
    const nearbyAnimals = Object.values(this.bot.entities).filter(entity =>
      animals.includes(entity.name) &&
      entity.position.distanceTo(this.bot.entity.position) < 30
    );

    if (nearbyAnimals.length > 0) {
      await this.botInstance.taskManager.huntNearbyAnimals();
    }
  }

  async doRandomTask() {
    const tasks = ['look_around', 'collect_nearby_items'];
    const task = tasks[Math.floor(Math.random() * tasks.length)];

    if (task === 'look_around') {
      await this.lookAround();
    } else if (task === 'collect_nearby_items') {
      const items = Object.values(this.bot.entities).filter(entity => 
        entity.name === 'item' && 
        entity.position.distanceTo(this.bot.entity.position) < 16
      );
      
      if (items.length > 0) {
        await this.botInstance.taskManager.collectNearbyItems();
      }
    }
  }

  // Helper methods

  getNearbyHostileMobs() {
    const hostileMobs = ['zombie', 'skeleton', 'creeper', 'spider', 'enderman'];
    return Object.values(this.bot.entities).filter(entity =>
      hostileMobs.includes(entity.name) &&
      entity.position.distanceTo(this.bot.entity.position) < 16
    );
  }

  isInventoryFull() {
    return this.bot.inventory.items().length >= 36;
  }

  hasFood() {
    const foodItems = [
      'cooked_beef', 'cooked_porkchop', 'cooked_chicken',
      'bread', 'apple', 'carrot', 'potato'
    ];
    return this.bot.inventory.items().some(item => 
      foodItems.includes(item.name)
    );
  }

  async lookAround() {
    try {
      await this.bot.look(0, 0);
      await this.sleep(500);
      await this.bot.look(Math.PI / 2, 0);
      await this.sleep(500);
    } catch (err) {
      // Ignore look errors
    }
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

module.exports = AutonomousBehavior;