import api from "../utils/axiosInstance";

export const getOfficers = () => api.get("/officers");
export const createOfficer = (data) => api.post("/officers", data);
export const updateOfficer = (id, data) => api.put(`/officers/${id}`, data);
export const deleteOfficer = (id) => api.delete(`/officers/${id}`);
export const getOfficerById = (id) => api.get(`/officers/${id}`);
