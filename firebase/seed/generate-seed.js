/**
 * Generates firebase/seed/ecosystem_seed.json from the existing data/database_seed.json
 * plus the authoritative 10-bus route stop sequences from packages/common-services.
 * Zero secrets are included; admin UIDs must be added separately via Firebase Console.
 */
const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '../..');
const originalSeed = JSON.parse(
  fs.readFileSync(path.join(rootDir, 'data/database_seed.json'), 'utf8')
);

const constantsSrc = fs.readFileSync(
  path.join(rootDir, 'packages/common-services/src/constants.ts'),
  'utf8'
);

// Use compiled or direct JS-safe route seed via data/database_seed.json + js/firebase-config.js
const vm = require('vm');
const configCode = fs.readFileSync(
  path.join(rootDir, 'js/firebase-config.js'),
  'utf8'
);
const sandbox = { window: {}, console };
vm.createContext(sandbox);
vm.runInContext(configCode, sandbox);

const appConfig = sandbox.window.APP_CONFIG;
const buses = { ...originalSeed.buses };

appConfig.BUSES.forEach((b) => {
  buses[b.id] = {
    ...(buses[b.id] || {}),
    busId: b.id,
    name: b.name,
    route: b.route,
    driverName: b.driverName,
    vehicleNumber: b.vehicleNumber,
    active: true,
    latitude: buses[b.id]?.latitude ?? 15.796169,
    longitude: buses[b.id]?.longitude ?? 74.473989,
    accuracy: buses[b.id]?.accuracy ?? 10,
    speed: buses[b.id]?.speed ?? 0,
    heading: buses[b.id]?.heading ?? 0,
    timestamp: buses[b.id]?.timestamp ?? 0,
    status: buses[b.id]?.status ?? 'offline',
  };
});

const routes = {};
Object.keys(appConfig.ROUTES).forEach((busId) => {
  routes[busId] = {
    busId,
    routeName: appConfig.ROUTES[busId].routeName,
    stops: appConfig.ROUTES[busId].stops,
  };
});

const output = {
  buses,
  drivers: originalSeed.drivers || {},
  routes,
  system: {
    ...(originalSeed.system || {}),
    appName: 'JCE College Bus Tracker',
    version: '2.0.0',
    maintenanceMode: false,
    allowGuestStudentTracking: true,
    announcement: '',
    liveThresholdMs: 30000,
    staleThresholdMs: 120000,
    lastUpdated: Date.now(),
  },
};

const outPath = path.join(__dirname, 'ecosystem_seed.json');
fs.writeFileSync(outPath, JSON.stringify(output, null, 2));
console.log(`Generated ${outPath} with ${Object.keys(buses).length} buses and ${Object.keys(routes).length} routes.`);
