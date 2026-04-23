// src/services/subUsers.js
import api from "../utils/axiosInstance";

const BASE = "/subusers"; // backend route

// List with optional query params (pagination, filters, search)
export const getSubUsers = (params = {}) =>
  api.get(BASE, {
    params: { ...params, _t: Date.now() }, // cache-buster
    headers: { "Cache-Control": "no-cache" },
  });

// Get single sub-user by ID
export const getSubUserById = (id) =>
  api.get(`${BASE}/${id}`, {
    headers: { "Cache-Control": "no-cache" },
  });

// Create new sub-user
export const createSubUser = (data) => api.post(BASE, data);

// Update existing sub-user
export const updateSubUser = (id, data) => api.patch(`${BASE}/${id}`, data);

// Delete sub-user
export const deleteSubUser = (id) => api.delete(`${BASE}/${id}`);

// Toggle block/unblock sub-user
export const toggleBlockSubUser = (id) =>
  api.patch(`${BASE}/${id}/toggle-block`);
