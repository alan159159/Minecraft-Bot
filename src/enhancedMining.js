const { goals } = require('mineflayer-pathfinder');

class EnhancedMining {
  constructor(bot, botInstance) {
    this.bot = bot;
    this.botInstance = botInstance;
    this.miningActive = false;
    this.chestPosition = null;
    this.startPosition = null;
    this.targetBlock = null;
    this.minedCount = 0;
  }

  async startMining(blockName) {
    if (this.miningActive) {
      this.bot.chat('Already mining');
      return;
    }

    const mcData = require('minecraft-data')(this.bot.version);
    const blockType = mcData.blocksByName[blockName];

    if (!blockType) {
      this.bot.chat(`Unknown block: ${blockName}`);
      return;
    }

    this.miningActive = true;
    this.targetBlock = blockType;
    this.startPosition = this.bot.entity.position.clone();
    this.botInstance.state.currentTask = 'enhanced_mining';
    this.minedCount = 0;

    this.bot.chat(`Starting mining for ${blockName}...`);
    
    await this.miningLoop();
  }

  async miningLoop() {
    while (this.miningActive) {
      try {
        if (this.isInventoryFull()) {
          if (this.chestPosition) {
            this.bot.chat('Inventory full - depositing...');
            await this.depositToChest();
          } else {
            this.bot.chat('Inventory full! Set chest with !setchest');
            this.stopMining();
            break;
          }
        }

        const block = this.bot.findBlock({
          matching: this.targetBlock.id,
          maxDistance: 64
        });

        if (!block) {
          this.bot.chat(`Done - mined ${this.minedCount} ${this.targetBlock.name}`);
          this.stopMining();
          break;
        }

        await this.mineBlock(block);
        this.minedCount++;
        
        await this.sleep(500);

      } catch (err) {
        console.error('Enhanced mining error:', err);
        this.bot.chat('Mining error');
        this.stopMining();
        break;
      }
    }
  }

  async mineBlock(block) {
    try {
      await this.equipBestTool(block);

      const goal = new goals.GoalNear(block.position.x, block.position.y, block.position.z, 4);
      await this.bot.pathfinder.goto(goal);

      await this.bot.dig(block);
      // Removed chat spam for each mined block
      
    } catch (err) {
      console.error('Error mining block:', err);
      throw err;
    }
  }

  async equipBestTool(block) {
    const tools = this.bot.inventory.items().filter(item => 
      item.name.includes('pickaxe') || 
      item.name.includes('axe') || 
      item.name.includes('shovel')
    );

    if (tools.length > 0) {
      const materialOrder = ['diamond', 'iron', 'stone', 'wooden'];
      tools.sort((a, b) => {
        const aMaterial = materialOrder.findIndex(m => a.name.includes(m));
        const bMaterial = materialOrder.findIndex(m => b.name.includes(m));
        return aMaterial - bMaterial;
      });

      try {
        await this.bot.equip(tools[0], 'hand');
      } catch (err) {
        console.error('Error equipping tool:', err);
      }
    }
  }

  async depositToChest() {
    if (!this.chestPosition) return;

    try {
      await this.botInstance.navigation.goToCoordinates(
        this.chestPosition.x,
        this.chestPosition.y,
        this.chestPosition.z
      );

      const chestBlock = this.bot.blockAt(this.chestPosition);
      
      if (!chestBlock || chestBlock.name !== 'chest') {
        this.bot.chat('Chest not found at saved location');
        return;
      }

      const chest = await this.bot.openContainer(chestBlock);

      const itemsToKeep = ['pickaxe', 'sword', 'axe', 'shovel', 'torch', 'food'];
      
      for (const item of this.bot.inventory.items()) {
        const shouldKeep = itemsToKeep.some(keyword => item.name.includes(keyword));
        
        if (!shouldKeep) {
          try {
            await chest.deposit(item.type, null, item.count);
          } catch (err) {
            console.error('Error depositing item:', err);
          }
        }
      }

      chest.close();
      this.bot.chat('Items deposited');

      if (this.startPosition) {
        await this.botInstance.navigation.goToCoordinates(
          Math.floor(this.startPosition.x),
          Math.floor(this.startPosition.y),
          Math.floor(this.startPosition.z)
        );
      }

    } catch (err) {
      console.error('Error depositing to chest:', err);
      this.bot.chat('Could not deposit to chest');
    }
  }

  setDepositChest(position) {
    this.chestPosition = {
      x: Math.floor(position.x),
      y: Math.floor(position.y),
      z: Math.floor(position.z)
    };
    this.bot.chat(`Chest location saved`);
  }

  stopMining() {
    this.miningActive = false;
    this.targetBlock = null;
    this.botInstance.state.currentTask = null;
    this.bot.chat('Mining stopped');
  }

  isInventoryFull() {
    const items = this.bot.inventory.items();
    return items.length >= 32;
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

module.exports = EnhancedMining;