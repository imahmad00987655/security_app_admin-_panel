import api from "../utils/axiosInstance";

export const getSites = () => api.get("/sites");
export const createSite = (data) => api.post("/sites", data);
export const updateSite = (id, data) => api.put(`/sites/${id}`, data);
export const deleteSite = (id) => api.delete(`/sites/${id}`);
export const getSiteById = (id) => api.get(`/sites/${id}`);
