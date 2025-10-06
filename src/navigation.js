const { goals } = require('mineflayer-pathfinder');

class Navigation {
  constructor(bot, botInstance) {
    this.bot = bot;
    this.botInstance = botInstance;
    this.isFollowing = false;
    this.followingPlayer = null;
    this.followInterval = null;
  }

  async goToCoordinates(x, y, z) {
    this.stopFollowing();
    
    const goal = new goals.GoalBlock(x, y, z);
    
    try {
      await this.bot.pathfinder.goto(goal);
      // Only announce arrival if it's a waypoint command, not every single movement
    } catch (err) {
      console.error('Navigation error:', err);
      this.bot.chat('Could not reach destination');
    }
  }

  async comeToPlayer(username) {
    const player = this.bot.players[username];
    
    if (!player || !player.entity) {
      this.bot.chat('Cannot see you');
      return;
    }

    this.stopFollowing();

    const goal = new goals.GoalNear(
      player.entity.position.x,
      player.entity.position.y,
      player.entity.position.z,
      2
    );

    try {
      await this.bot.pathfinder.goto(goal);
      // Silent arrival - no need to announce
    } catch (err) {
      console.error('Navigation error:', err);
      this.bot.chat('Could not reach you');
    }
  }

  followPlayer(username) {
    const player = this.bot.players[username];
    
    if (!player || !player.entity) {
      this.bot.chat('Cannot see you');
      return;
    }

    this.stopFollowing();
    this.isFollowing = true;
    this.followingPlayer = username;
    // Chat message moved to commands.js so it only announces once

    this.followInterval = setInterval(() => {
      const player = this.bot.players[this.followingPlayer];
      
      if (!this.isFollowing || !player || !player.entity) {
        this.stopFollowing();
        return;
      }

      const goal = new goals.GoalNear(
        player.entity.position.x,
        player.entity.position.y,
        player.entity.position.z,
        3
      );

      this.bot.pathfinder.setGoal(goal, true);
    }, 1000);
  }

  stopFollowing() {
    if (this.followInterval) {
      clearInterval(this.followInterval);
      this.followInterval = null;
    }
    
    this.isFollowing = false;
    this.followingPlayer = null;
    
    if (this.bot.pathfinder) {
      this.bot.pathfinder.setGoal(null);
    }
  }
}

module.exports = Navigation;