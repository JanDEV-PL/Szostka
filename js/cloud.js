// The app's own Firebase database, used for classes, friends and sync unless someone
// connects their own. Both values are public by design (every client sees them); the
// database rules in firebase/database.rules.json are what keeps the data safe.
// Leave them empty to ship without a built-in database: then every screen asks for one.

const BUILT_IN = {
  db: 'https://szostka1e-default-rtdb.europe-west1.firebasedatabase.app',
  apiKey: 'AIzaSyAazstV-f8aoZXwgeieKto3-b3mDcfk2o0',
};

/** The built-in database as { db, apiKey }, or null when the app ships without one. */
export const builtInDb = () => (BUILT_IN.db && BUILT_IN.apiKey ? { ...BUILT_IN } : null);
