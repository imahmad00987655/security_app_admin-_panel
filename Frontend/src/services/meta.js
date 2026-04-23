import api from "../utils/axiosInstance";

export const getMetaData = () => api.get("/meta");
