import api from "../utils/axiosInstance";

export const getShifts = () => api.get("/shifts");
export const createShift = (data) => api.post("/shifts", data);
export const updateShift = (id, data) => api.put(`/shifts/${id}`, data);
export const deleteShift = (id) => api.delete(`/shifts/${id}`);
export const getShiftById = (id) => api.get(`/shifts/${id}`);
