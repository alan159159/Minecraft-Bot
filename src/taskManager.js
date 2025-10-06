const { goals } = require('mineflayer-pathfinder');

class TaskManager {
  constructor(bot, botInstance) {
    this.bot = bot;
    this.botInstance = botInstance;
    this.currentTask = null;
    this.taskInterval = null;
    this.guardInterval = null;
    this.shouldContinue = false;
  }

  async startMining(blockName) {
    this.stopCurrentTask();
    this.currentTask = 'mining';
    this.shouldContinue = true;
    this.botInstance.state.currentTask = 'mining_' + blockName;
    const mcData = require('minecraft-data')(this.bot.version);
    const blockType = mcData.blocksByName[blockName];

    if (!blockType) {
      this.bot.chat('Unknown block: ' + blockName);
      return;
    }

    this.bot.chat('Starting mining...');

    const mineNext = async () => {
      if (!this.shouldContinue || this.currentTask !== 'mining') {
        return;
      }

      try {
        const block = this.bot.findBlock({
          matching: blockType.id,
          maxDistance: 64
        });

        if (!block) {
          this.bot.chat('No ' + blockName + ' found nearby');
          this.stopCurrentTask();
          return;
        }

        await this.bot.collectBlock.collect(block);
        // Removed chat spam for each mined block
        
        setTimeout(mineNext, 500);
      } catch (err) {
        console.error('Mining error:', err);
        this.bot.chat('Mining stopped');
        this.stopCurrentTask();
      }
    };

    mineNext();
  }

  async collectNearbyItems() {
    this.stopCurrentTask();
    this.currentTask = 'collecting';
    this.botInstance.state.currentTask = 'collecting';
    this.bot.chat('Collecting items...');

    const collectLoop = async () => {
      if (!this.shouldContinue || this.currentTask !== 'collecting') {
        return;
      }

      try {
        const items = Object.values(this.bot.entities).filter(entity => 
          entity.name === 'item' && 
          entity.position.distanceTo(this.bot.entity.position) < 16
        );

        if (items.length === 0) {
          this.bot.chat('No items nearby');
          this.stopCurrentTask();
          return;
        }

        const nearestItem = items.sort((a, b) => 
          a.position.distanceTo(this.bot.entity.position) - 
          b.position.distanceTo(this.bot.entity.position)
        )[0];

        const goal = new goals.GoalBlock(
          Math.floor(nearestItem.position.x),
          Math.floor(nearestItem.position.y),
          Math.floor(nearestItem.position.z)
        );

        await this.bot.pathfinder.goto(goal);
        
        setTimeout(collectLoop, 500);
      } catch (err) {
        console.error('Collection error:', err);
        this.bot.chat('Collection stopped');
        this.stopCurrentTask();
      }
    };

    this.shouldContinue = true;
    collectLoop();
  }

  async startFarming(waypoints) {
    this.stopCurrentTask();
    this.currentTask = 'farming';
    this.botInstance.state.currentTask = 'farming';
    
    const farmWaypoint = waypoints.getWaypoint('farm');
    
    if (!farmWaypoint || typeof farmWaypoint.x === 'undefined' || 
        typeof farmWaypoint.y === 'undefined' || typeof farmWaypoint.z === 'undefined') {
      this.bot.chat('Farm waypoint not set! Use !savewaypoint farm');
      return;
    }

    const hoe = this.bot.inventory.items().find(item => 
      item.name.includes('hoe')
    );

    if (!hoe) {
      this.bot.chat('I need a hoe to farm');
      this.stopCurrentTask();
      return;
    }

    this.bot.chat('Starting farming...');
    this.shouldContinue = true;

    try {
      try {
        await this.botInstance.navigation.goToCoordinates(
          farmWaypoint.x,
          farmWaypoint.y,
          farmWaypoint.z
        );
      } catch (navErr) {
        console.error('Navigation to farm failed:', navErr);
        this.bot.chat('Could not reach farm');
        this.stopCurrentTask();
        return;
      }

      const mcData = require('minecraft-data')(this.bot.version);
      const wheatBlock = mcData.blocksByName['wheat'];
      const carrotBlock = mcData.blocksByName['carrots'];
      const potatoBlock = mcData.blocksByName['potatoes'];
      const beetrootBlock = mcData.blocksByName['beetroots'];

      const farmLoop = async () => {
        if (!this.shouldContinue || this.currentTask !== 'farming') {
          return;
        }

        try {
          let foundCrops = [];
          
          try {
            foundCrops = this.bot.findBlocks({
              matching: (block) => {
                if (!block || !block.type) return false;
                
                return block.type === wheatBlock?.id || 
                       block.type === carrotBlock?.id || 
                       block.type === potatoBlock?.id || 
                       block.type === beetrootBlock?.id;
              },
              maxDistance: 64,
              count: 1000
            });
          } catch (findErr) {
            console.error('Error finding crops:', findErr);
            setTimeout(farmLoop, 5000);
            return;
          }
          
          const matureCrops = [];
          for (const pos of foundCrops) {
            try {
              const block = this.bot.blockAt(pos);
              if (!block) continue;
              
              const isMature = block.metadata === 7 || 
                              block.getProperties?.()?.age === 7 ||
                              block.getProperties?.()?.age === '7';
              
              if (isMature) {
                matureCrops.push({ pos, cropType: block.name });
              }
            } catch (err) {
              continue;
            }
          }

          if (matureCrops.length === 0) {
            // Silent check - no announcement
            setTimeout(farmLoop, 10000);
            return;
          }

          // Only announce if there are crops to harvest
          this.bot.chat(`Harvesting ${matureCrops.length} crops...`);

          matureCrops.sort((a, b) => {
            const distA = a.pos.distanceTo(this.bot.entity.position);
            const distB = b.pos.distanceTo(this.bot.entity.position);
            return distA - distB;
          });

          let harvestedCount = 0;
          let replantedCount = 0;

          for (const cropData of matureCrops) {
            if (!this.shouldContinue) break;

            const cropPos = cropData.pos;
            const cropType = cropData.cropType;

            try {
              const cropBlock = this.bot.blockAt(cropPos);
              if (!cropBlock || cropBlock.name === 'air') {
                continue;
              }

              const goal = new goals.GoalGetToBlock(cropPos.x, cropPos.y, cropPos.z);
              
              try {
                await Promise.race([
                  this.bot.pathfinder.goto(goal),
                  this.sleep(10000).then(() => { throw new Error('Timeout'); })
                ]);
              } catch (pathErr) {
                try {
                  const simpleGoal = new goals.GoalNear(cropPos.x, cropPos.y, cropPos.z, 1);
                  await Promise.race([
                    this.bot.pathfinder.goto(simpleGoal),
                    this.sleep(5000).then(() => { throw new Error('Timeout'); })
                  ]);
                } catch (fallbackErr) {
                  continue;
                }
              }

              const currentBlock = this.bot.blockAt(cropPos);
              if (!currentBlock || currentBlock.name === 'air') {
                continue;
              }

              const distance = this.bot.entity.position.distanceTo(cropPos);
              if (distance > 5) {
                continue;
              }

              try {
                await this.bot.dig(currentBlock);
                harvestedCount++;
                await this.sleep(200);
              } catch (digErr) {
                continue;
              }

              try {
                const replanted = await this.replantCrop(cropPos, cropType);
                if (replanted) {
                  replantedCount++;
                }
                await this.sleep(200);
              } catch (plantErr) {
                // Silent failure
              }

            } catch (cropErr) {
              continue;
            }
          }

          this.bot.chat(`Done - Harvested: ${harvestedCount}, Replanted: ${replantedCount}`);
          
          setTimeout(farmLoop, 10000);

        } catch (err) {
          console.error('Farming loop error:', err);
          this.bot.chat('Farming error');
          this.stopCurrentTask();
        }
      };

      farmLoop();

    } catch (err) {
      console.error('Farming initialization error:', err);
      this.bot.chat('Could not start farming');
      this.stopCurrentTask();
      this.botInstance.state.status = 'idle';
    }
  }

  async replantCrop(cropPos, cropType) {
    let seedName = null;
    
    if (cropType === 'wheat') {
      seedName = 'wheat_seeds';
    } else if (cropType === 'carrots') {
      seedName = 'carrot';
    } else if (cropType === 'potatoes') {
      seedName = 'potato';
    } else if (cropType === 'beetroots') {
      seedName = 'beetroot_seeds';
    }

    if (!seedName) {
      return false;
    }

    const seed = this.bot.inventory.items().find(item => 
      item && item.name === seedName
    );

    if (!seed) {
      return false;
    }

    try {
      await this.bot.equip(seed, 'hand');
      await this.sleep(100);

      const farmlandPos = cropPos.offset(0, -1, 0);
      const farmlandBlock = this.bot.blockAt(farmlandPos);
      
      if (!farmlandBlock || farmlandBlock.name !== 'farmland') {
        return false;
      }

      await this.bot.lookAt(farmlandBlock.position);
      await this.sleep(100);

      await this.bot.activateBlock(farmlandBlock);
      await this.sleep(100);

      return true;

    } catch (err) {
      return false;
    }
  }

  async huntNearbyAnimals() {
    this.stopCurrentTask();
    this.currentTask = 'hunting';
    this.botInstance.state.currentTask = 'hunting';
    this.shouldContinue = true;
    this.bot.chat('Starting hunt...');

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

    const huntLoop = async () => {
      if (!this.shouldContinue || this.currentTask !== 'hunting') {
        return;
      }

      try {
        const animals = ['cow', 'pig', 'chicken', 'sheep'];
        let target = null;
        let closestDistance = Infinity;

        for (const animal of animals) {
          const entities = Object.values(this.bot.entities).filter(e => 
            e.name === animal && 
            e.position.distanceTo(this.bot.entity.position) < 16
          );
          
          for (const entity of entities) {
            const dist = entity.position.distanceTo(this.bot.entity.position);
            if (dist < closestDistance) {
              closestDistance = dist;
              target = entity;
            }
          }
        }

        if (!target) {
          this.bot.chat('No animals nearby');
          this.stopCurrentTask();
          return;
        }

        try {
          await this.bot.pvp.attack(target);
          await this.sleep(2000);
        } catch (attackErr) {
          console.error('Attack error:', attackErr);
        }
        
        setTimeout(huntLoop, 1000);
      } catch (err) {
        console.error('Hunting error:', err);
        this.bot.chat('Hunt stopped');
        this.stopCurrentTask();
      }
    };

    huntLoop();
  }

  async startGuarding(range = 16) {
    this.stopCurrentTask();
    this.currentTask = 'guarding';
    this.botInstance.state.currentTask = 'guarding';
    this.bot.chat(`Guarding area (${range} blocks)`);

    this.guardInterval = setInterval(() => {
      if (!this.shouldContinue || this.currentTask !== 'guarding') {
        if (this.guardInterval) {
          clearInterval(this.guardInterval);
          this.guardInterval = null;
        }
        return;
      }

      try {
        const hostiles = ['zombie', 'skeleton', 'creeper', 'spider', 'enderman'];
        let target = null;

        for (const hostile of hostiles) {
          const entity = Object.values(this.bot.entities).find(e => 
            e.name === hostile && 
            e.position.distanceTo(this.bot.entity.position) < range
          );
          if (entity) {
            target = entity;
            break;
          }
        }

        if (target) {
          this.bot.pvp.attack(target);
        }
      } catch (err) {
        console.error('Guard error:', err);
      }
    }, 500);

    this.shouldContinue = true;
  }

  stopCurrentTask() {
    this.shouldContinue = false;
    
    if (this.taskInterval) {
      clearInterval(this.taskInterval);
      this.taskInterval = null;
    }

    if (this.guardInterval) {
      clearInterval(this.guardInterval);
      this.guardInterval = null;
    }

    if (this.bot.pathfinder) {
      this.bot.pathfinder.setGoal(null);
    }

    if (this.bot.pvp) {
      this.bot.pvp.stop();
    }

    this.currentTask = null;
    this.botInstance.state.currentTask = null;
    this.botInstance.state.status = 'idle';
  }

  async startTunnelMining() {
    this.stopCurrentTask();
    this.currentTask = 'tunnel_mining';
    this.botInstance.state.currentTask = 'tunnel_mining';
    this.shouldContinue = true;

    this.bot.chat('Starting 3x3 tunnel...');

    const pickaxe = this.bot.inventory.items().find(item => 
      item.name.includes('pickaxe')
    );

    if (!pickaxe) {
      this.bot.chat('Need a pickaxe');
      this.stopCurrentTask();
      return;
    }

    await this.bot.equip(pickaxe, 'hand');

    const startPos = this.bot.entity.position.clone();
    const direction = this.getCardinalDirection();
    let blocksForward = 0;
    const hasTorches = this.bot.inventory.items().some(item => item.name === 'torch');

    const tunnelLoop = async () => {
      if (!this.shouldContinue || this.currentTask !== 'tunnel_mining') {
        return;
      }

      try {
        if (await this.checkLavaAhead(direction)) {
          this.bot.chat('Lava detected - stopping');
          this.stopCurrentTask();
          return;
        }

        if (await this.checkHoleAhead(direction)) {
          this.bot.chat('Hole detected - stopping');
          this.stopCurrentTask();
          return;
        }

        await this.mine3x3Section(direction);
        await this.moveForward(direction);
        blocksForward++;

        if (hasTorches && blocksForward % 8 === 0) {
          await this.placeTorch();
        }

        setTimeout(tunnelLoop, 500);

      } catch (err) {
        console.error('Tunnel mining error:', err);
        this.bot.chat('Tunnel error');
        this.stopCurrentTask();
      }
    };

    tunnelLoop();
  }

  getCardinalDirection() {
    const yaw = this.bot.entity.yaw;
    const deg = (yaw * 180 / Math.PI + 360) % 360;
    
    if (deg >= 315 || deg < 45) return 'south';
    if (deg >= 45 && deg < 135) return 'west';
    if (deg >= 135 && deg < 225) return 'north';
    return 'east';
  }

  async checkLavaAhead(direction) {
    const pos = this.bot.entity.position;
    const offsets = this.getDirectionOffsets(direction);
    
    for (let x = -1; x <= 1; x++) {
      for (let y = 0; y <= 2; y++) {
        const checkPos = pos.offset(
          offsets.x * 3 + x * offsets.perpX,
          y,
          offsets.z * 3 + x * offsets.perpZ
        );
        const block = this.bot.blockAt(checkPos);
        if (block && (block.name === 'lava' || block.name === 'flowing_lava')) {
          return true;
        }
      }
    }
    return false;
  }

  async checkHoleAhead(direction) {
    const pos = this.bot.entity.position;
    const offsets = this.getDirectionOffsets(direction);
    
    for (let x = -1; x <= 1; x++) {
      const checkPos = pos.offset(
        offsets.x * 2 + x * offsets.perpX,
        -1,
        offsets.z * 2 + x * offsets.perpZ
      );
      const block = this.bot.blockAt(checkPos);
      if (!block || block.name === 'air' || block.name === 'cave_air') {
        return true;
      }
    }
    return false;
  }

  async mine3x3Section(direction) {
    const pos = this.bot.entity.position;
    const offsets = this.getDirectionOffsets(direction);

    for (let x = -1; x <= 1; x++) {
      for (let y = 0; y <= 2; y++) {
        const blockPos = pos.offset(
          offsets.x + x * offsets.perpX,
          y,
          offsets.z + x * offsets.perpZ
        );
        
        const block = this.bot.blockAt(blockPos);
        if (block && block.name !== 'air' && block.name !== 'cave_air') {
          try {
            await this.bot.dig(block);
          } catch (err) {
            console.error('Error mining block:', err);
          }
        }
      }
    }
  }

  getDirectionOffsets(direction) {
    switch(direction) {
      case 'north': return { x: 0, z: -1, perpX: 1, perpZ: 0 };
      case 'south': return { x: 0, z: 1, perpX: 1, perpZ: 0 };
      case 'east': return { x: 1, z: 0, perpX: 0, perpZ: 1 };
      case 'west': return { x: -1, z: 0, perpX: 0, perpZ: 1 };
    }
  }

  async moveForward(direction) {
    const offsets = this.getDirectionOffsets(direction);
    const currentPos = this.bot.entity.position;
    const targetPos = currentPos.offset(offsets.x, 0, offsets.z);
    
    const goal = new goals.GoalBlock(
      Math.floor(targetPos.x),
      Math.floor(targetPos.y),
      Math.floor(targetPos.z)
    );
    
    await this.bot.pathfinder.goto(goal);
  }

  async placeTorch() {
    const torch = this.bot.inventory.items().find(item => item.name === 'torch');
    if (!torch) return;

    try {
      await this.bot.equip(torch, 'hand');
      
      const pos = this.bot.entity.position;
      const referenceBlock = this.bot.blockAt(pos.offset(1, 1, 0));
      
      if (referenceBlock && referenceBlock.name !== 'air') {
        await this.bot.placeBlock(referenceBlock, new this.bot.vec3(-1, 0, 0));
      }
      
      const pickaxe = this.bot.inventory.items().find(item => item.name.includes('pickaxe'));
      if (pickaxe) {
        await this.bot.equip(pickaxe, 'hand');
      }
    } catch (err) {
      console.error('Error placing torch:', err);
    }
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

module.exports = TaskManager;