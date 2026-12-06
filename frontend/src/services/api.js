import axios from 'axios'

const API = axios.create({
    // Every API address starts with /api. With VITE_API_URL empty the calls stay
    // on the same site: Vite proxies /api in dev, Express serves the build in prod
    // (a trailing slash in VITE_API_URL is dropped so paths never become //api)
    baseURL: (import.meta.env.VITE_API_URL || '').replace(/\/+$/, ''),
    withCredentials: true,
    // A sleeping free-tier server takes up to ~50s to wake; past this, give up
    timeout: 70000,
    headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
    }
})

// Add response interceptor for better error handling
API.interceptors.response.use(
    response => response,
    error => {
        console.error('API Error:', error.response?.data || error.message)
        return Promise.reject(error)
    }
)

// ============ AUTH APIS ============
export const getCurrentUser = () => API.get('/api/current-user')
export const logout = () => API.post('/api/logout')

// ============ DONOR APIS ============
export const donorLogin = (data) => API.post('/api/donor/login', data)

// Forgot password, for donors and banks (type: 'donor' or 'bank')
export const forgotPassword = (data) => API.post('/api/auth/forgot-password', data)
export const checkResetLink = (token) => API.get(`/api/auth/reset-password/${token}`)
export const resetPassword = (data) => API.post('/api/auth/reset-password', data)
export const donorSignup = (data) => API.post('/api/donor/signup', data)
export const getDonorDashboard = () => API.get('/api/donor/dashboard')
export const updateDonor = (id, data) => API.put(`/api/donor/profile/${id}`, data)
export const searchBanksByLocation = (data) => API.post('/api/donor/banks/search', data)
export const donateRequest = (data) => API.post('/api/donor/donation-request', data)
export const dropRequest = (donorId) => API.delete(`/api/donor/donation-request/${donorId}`)
export const getDonationHistory = () => API.get('/api/donor/donation-history')
export const getAllBanks = () => API.get('/api/donor/banks')

// ============ BANK APIS ============
export const bankLogin = (data) => API.post('/api/bank/login', data)
export const bankRegister = (data) => API.post('/api/bank/register', data)
export const checkBankEmail = (email) => API.post('/api/bank/check-email', { email })
export const getBankDashboard = () => API.get('/api/bank/dashboard')
export const updateBank = (bankId, data) => API.put(`/api/bank/profile/${bankId}`, data)
export const changeBankPassword = (data) => API.post('/api/bank/change-password', data)
export const approveDonation = (donationId, data) => API.post(`/api/bank/donation/approve/${donationId}`, data)
export const completeDonation = (donationId, bankId, donorId, screening) => API.post(`/api/bank/donation/complete/${donationId}/${bankId}/${donorId}`, { screening })
export const deferDonation = (donationId, data) => API.post(`/api/bank/donation/defer/${donationId}`, data)
export const getBankInventory = () => API.get('/api/bank/inventory')
export const getBankStock = () => API.get('/api/bank/stock')
// action: 'issue' (given to a patient) or 'discard'
export const markStockUnit = (unitId, action) => API.post(`/api/bank/units/${unitId}/${action}`)
export const removeUntrackedUnit = (group) => API.post(`/api/bank/stock/${encodeURIComponent(group)}/untracked`)
export const updateStockSettings = (data) => API.put('/api/bank/stock-settings', data)
export const getBankDonations = () => API.get('/api/bank/donations')

// ============ ADMIN APIS ============
export const adminLogin = (data) => API.post('/api/admin/login', data)
export const adminSignup = (data) => API.post('/api/admin/signup', data)
export const getAdminDashboard = () => API.get('/api/admin/dashboard')
export const acceptBank = (bankId) => API.post(`/api/admin/acceptBloodBank/${bankId}`)
export const rejectBank = (bankId) => API.post(`/api/admin/rejectBloodBank/${bankId}`)
export const resetBankPassword = (bankId) => API.post(`/api/admin/resetBankPassword/${bankId}`)
export const acceptCamp = (campId) => API.post(`/api/admin/acceptCamp/${campId}`)
export const rejectCamp = (campId) => API.post(`/api/admin/rejectCamp/${campId}`)
export const getAllBanksAdmin = () => API.get('/api/admin/banks')
export const getAllCampsAdmin = () => API.get('/api/admin/camps')

// Urgent blood requests
export const getBloodRequests = () => API.get('/api/requests')
export const postBloodRequest = (data) => API.post('/api/requests', data)
export const getAdminRequests = () => API.get('/api/admin/requests')
export const approveRequest = (id) => API.post(`/api/admin/requests/${id}/approve`)
export const rejectRequest = (id) => API.post(`/api/admin/requests/${id}/reject`)
export const closeRequest = (id) => API.post(`/api/admin/requests/${id}/close`)
export const updateDonorAlerts = (data) => API.put('/api/donor/alerts', data)

// ============ CAMP APIS ============
export const campRegister = (data) => API.post('/api/camp/register', data)
export const searchCamps = (data) => API.post('/api/camp/search', data)
export const getAllCamps = () => API.get('/api/camp/camps')

// ============ AVAILABILITY APIS ============
export const searchBloodStock = (data) => API.post('/api/availability/search', data)
export const getBloodGroups = () => API.get('/api/availability/blood-groups')
export const getStates = () => API.get('/api/availability/states')

// ============ PUBLIC ============
export const getPublicStats = () => API.get('/api/stats')
export const getDistricts = (state) => API.get(`/api/availability/districts/${encodeURIComponent(state)}`)

export default API