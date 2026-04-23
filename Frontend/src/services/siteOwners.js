import api from "../utils/axiosInstance";

export const getSiteOwners = () => api.get("/site-owners");
export const createSiteOwner = (data) => api.post("/site-owners", data);
export const updateSiteOwner = (id, data) =>
  api.put(`/site-owners/${id}`, data);
export const deleteSiteOwner = (id) => api.delete(`/site-owners/${id}`);
export const getSiteOwnerById = (id) => api.get(`/site-owners/${id}`);

export const getShiftDailyReport = (shiftId, { from, to } = {}) =>
  api.get(`/site-owners/${shiftId}/report`, {
    params: { from, to }, // pass "YYYY-MM-DD" strings if you want to filter a range
  });
