import api from "../utils/axiosInstance";

export const getServices = () => api.get("/services");
export const createService = async (data) => {
  try {
    const response = await api.post("/services", data);
    return response.data;
  } catch (error) {
    console.error("Error creating service:", error.response || error.message);
    throw new Error(
      error.response?.data?.message || "Failed to create service"
    );
  }
};

export const updateService = (id, data) => {
  return api.put(`/services/${id}`, data);
};

export const deleteService = (id) => api.delete(`/services/${id}`);
export const getServiceById = (id) => api.get(`/services/${id}`);
