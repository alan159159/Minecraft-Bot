const fs = require('fs').promises;
const path = require('path');

class Waypoints {
  constructor() {
    this.waypoints = {};
    this.waypointsPath = path.join(__dirname, '../data/waypoints.json');
    this.loadWaypoints();
  }

  async loadWaypoints() {
    try {
      const data = await fs.readFile(this.waypointsPath, 'utf8');
      this.waypoints = JSON.parse(data);
      console.log('Waypoints loaded:', Object.keys(this.waypoints).length);
    } catch (err) {
      console.log('No waypoints file found, starting fresh');
      this.waypoints = {};
    }
  }

  async saveWaypointsToFile() {
    try {
      await fs.writeFile(this.waypointsPath, JSON.stringify(this.waypoints, null, 2));
    } catch (err) {
      console.error('Error saving waypoints:', err);
    }
  }

  saveWaypoint(name, posOrX, y, z) {
    // Handle both formats: saveWaypoint(name, {x, y, z}) or saveWaypoint(name, x, y, z)
    let position;
    if (typeof posOrX === 'object' && posOrX !== null) {
      position = {
        x: Math.floor(posOrX.x),
        y: Math.floor(posOrX.y),
        z: Math.floor(posOrX.z)
      };
    } else {
      position = {
        x: Math.floor(posOrX),
        y: Math.floor(y),
        z: Math.floor(z)
      };
    }

    this.waypoints[name] = position;
    this.saveWaypointsToFile();
    console.log(`Waypoint '${name}' saved at ${position.x}, ${position.y}, ${position.z}`);
  }

  getWaypoint(name) {
    return this.waypoints[name] || null;
  }

  listWaypoints() {
    return Object.keys(this.waypoints).map(name => ({
      name: name,
      x: this.waypoints[name].x,
      y: this.waypoints[name].y,
      z: this.waypoints[name].z
    }));
  }

  deleteWaypoint(name) {
    if (this.waypoints[name]) {
      delete this.waypoints[name];
      this.saveWaypointsToFile();
      return true;
    }
    return false;
  }
}

module.exports = Waypoints;