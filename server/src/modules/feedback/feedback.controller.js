'use strict';

const feedbackService = require('./feedback.service');
const { success, created, paginated } = require('../../utils/apiResponse');

const submit = async (req, res, next) => {
  try {
    const feedback = await feedbackService.submitFeedback(req.body, req.user);
    res.locals.auditTargetId = feedback.id;
    res.locals.auditHotelId = feedback.hotelId;
    res.locals.auditChanges = { after: feedback };
    return created(res, { feedback }, 'Thank you for sharing your stay feedback.');
  } catch (error) {
    return next(error);
  }
};

const list = async (req, res, next) => {
  try {
    const result = await feedbackService.listFeedback(req.query, req.user);
    return paginated(
      res,
      { feedback: result.feedback },
      result.page,
      result.limit,
      result.totalCount,
      'Feedback retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

const listPublic = async (req, res, next) => {
  try {
    const result = await feedbackService.listPublicFeedback(
      req.params.hotelId || null,
      req.query
    );
    return paginated(
      res,
      {
        hotel: result.hotel,
        averageRating: result.averageRating,
        totalReviews: result.totalReviews,
        feedback: result.feedback,
      },
      result.page,
      result.limit,
      result.totalCount,
      'Public hotel reviews retrieved.'
    );
  } catch (error) {
    return next(error);
  }
};

const summary = async (req, res, next) => {
  try {
    const report = await feedbackService.getFeedbackSummary(req.query, req.user);
    return success(res, { summary: report }, 'Feedback summary retrieved.');
  } catch (error) {
    return next(error);
  }
};

const getOne = async (req, res, next) => {
  try {
    const feedback = await feedbackService.getFeedbackById(req.params.id, req.user);
    return success(res, { feedback }, 'Feedback retrieved.');
  } catch (error) {
    return next(error);
  }
};

const respond = async (req, res, next) => {
  try {
    const result = await feedbackService.respondToFeedback(req.params.id, req.body, req.user);
    res.locals.auditTargetId = result.feedback.id;
    res.locals.auditHotelId = result.feedback.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { feedback: result.feedback }, 'Feedback response updated.');
  } catch (error) {
    return next(error);
  }
};

const moderate = async (req, res, next) => {
  try {
    const result = await feedbackService.moderateFeedback(req.params.id, req.body, req.user);
    res.locals.auditTargetId = result.feedback.id;
    res.locals.auditHotelId = result.feedback.hotelId;
    res.locals.auditChanges = { before: result.before, after: result.after };
    return success(res, { feedback: result.feedback }, 'Feedback moderation status updated.');
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  submit,
  list,
  listPublic,
  summary,
  getOne,
  respond,
  moderate,
};
