const fs = require('fs');
const path = require('path');

const DATA_DIR = path.resolve(process.env.CAREPULSE_DATA_DIR || path.join(__dirname, '../../data'));
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const getFilePath = (collectionName) => path.join(DATA_DIR, `${collectionName}.json`);

const readCollection = (collectionName) => {
  const filePath = getFilePath(collectionName);
  if (!fs.existsSync(filePath)) return [];
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
};

const writeCollection = (collectionName, items) => {
  const filePath = getFilePath(collectionName);
  const pending = filePath + '.tmp';
  fs.writeFileSync(pending, JSON.stringify(items, null, 2), 'utf8');
  fs.renameSync(pending, filePath);
};

const find = (collectionName, query = {}) => {
  const items = readCollection(collectionName);
  return items.filter(item => {
    return Object.keys(query).every(key => item[key] === query[key]);
  });
};

const findOne = (collectionName, query = {}) => {
  const results = find(collectionName, query);
  return results.length > 0 ? results[0] : null;
};

const insertOne = (collectionName, item) => {
  const items = readCollection(collectionName);
  const newItem = {
    _id: item._id || `id_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    ...item,
    createdAt: item.createdAt || new Date().toISOString(),
    updatedAt: item.updatedAt || new Date().toISOString()
  };
  items.push(newItem);
  writeCollection(collectionName, items);
  return newItem;
};

const updateOne = (collectionName, query, updateData) => {
  const items = readCollection(collectionName);
  const index = items.findIndex(item => {
    return Object.keys(query).every(key => item[key] === query[key]);
  });
  if (index === -1) return null;
  items[index] = {
    ...items[index],
    ...updateData,
    updatedAt: new Date().toISOString()
  };
  writeCollection(collectionName, items);
  return items[index];
};

const deleteOne = (collectionName, query) => {
  let items = readCollection(collectionName);
  const initialLength = items.length;
  items = items.filter(item => {
    return !Object.keys(query).every(key => item[key] === query[key]);
  });
  writeCollection(collectionName, items);
  return items.length < initialLength;
};

module.exports = {
  readCollection,
  writeCollection,
  find,
  findOne,
  insertOne,
  updateOne,
  deleteOne
};
