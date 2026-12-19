const documentService = require('../services/documentService');

async function getDocuments(req, res, next) {
  try {
    const { type, includeItems } = req.query;
    const shouldIncludeItems = includeItems === 'true' || includeItems === '1';
    const documents = await documentService.getAllDocuments(type, { includeItems: shouldIncludeItems });
    res.json({ success: true, count: documents.length, data: documents });
  } catch (err) {
    next(err);
  }
}

async function getDocument(req, res, next) {
  try {
    const document = await documentService.getDocumentById(req.params.id);
    if (!document) {
      return res.status(404).json({ success: false, error: 'Document not found' });
    }
    res.json({ success: true, data: document });
  } catch (err) {
    next(err);
  }
}

async function createDocument(req, res, next) {
  try {
    const document = await documentService.createDocument(req.body);
    res.status(201).json({ success: true, data: document });
  } catch (err) {
    next(err);
  }
}

async function updateDocument(req, res, next) {
  try {
    const document = await documentService.updateDocument(req.params.id, req.body);
    res.json({ success: true, data: document });
  } catch (err) {
    next(err);
  }
}

async function updateStatus(req, res, next) {
  try {
    const { status } = req.body;
    if (!status) {
      return res.status(400).json({ success: false, error: 'Status is required' });
    }
    const updated = await documentService.updateDocumentStatus(req.params.id, status);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

async function convertEstimate(req, res, next) {
  try {
    const result = await documentService.convertEstimateToInvoice(req.params.id);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getDocuments,
  getDocument,
  createDocument,
  updateDocument,
  updateStatus,
  convertEstimate,
};
