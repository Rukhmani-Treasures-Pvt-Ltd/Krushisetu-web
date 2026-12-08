// Fixed lists the admin panel picks from: places, crops, plans, roles.
import chilli from '../../assets/crops/chilli.jpg'
import cotton from '../../assets/crops/cotton.jpg'
import mango from '../../assets/crops/mango.jpg'
import onion from '../../assets/crops/onion.jpg'
import potato from '../../assets/crops/potato.jpg'
import rice from '../../assets/crops/rice.jpg'
import soybean from '../../assets/crops/soybean.jpg'
import tomato from '../../assets/crops/tomato.jpg'
import turmeric from '../../assets/crops/turmeric.jpg'
import wheat from '../../assets/crops/wheat.jpg'

export const STATE = 'Maharashtra'

// District → talukas → villages (a small sample of Maharashtra).
export const districts = {
  Nashik: { Sinnar: ['Sinnar', 'Wavi', 'Dodhi'], Niphad: ['Lasalgaon', 'Pimpalgaon', 'Ozar'], Dindori: ['Vani', 'Mohadi'] },
  Pune: { Khed: ['Rajgurunagar', 'Chakan'], Shirur: ['Shirur', 'Ranjangaon'], Haveli: ['Loni Kalbhor', 'Wagholi'], Baramati: ['Malegaon', 'Supe'], Daund: ['Yavat', 'Kedgaon'] },
  Ahmednagar: { Rahata: ['Shirdi', 'Loni'], Sangamner: ['Ghargaon', 'Ashvi'], Rahuri: ['Deolali', 'Takalimiya'] },
  Solapur: { Pandharpur: ['Bhalvani', 'Kasegaon'], Barshi: ['Vairag', 'Pangri'], Mohol: ['Kurul', 'Penur'] },
  Sangli: { Miraj: ['Arag', 'Bedag'], Tasgaon: ['Savlaj', 'Manjarde'], Walwa: ['Islampur', 'Ashta'] },
  Satara: { Karad: ['Umbraj', 'Masur'], Phaltan: ['Taradgaon', 'Sakharwadi'] },
  Kolhapur: { Karvir: ['Kasaba Bawda', 'Shiye'], Hatkanangale: ['Peth Vadgaon', 'Kabnur'] },
  Jalgaon: { Raver: ['Savda', 'Nimbhora'], Chopda: ['Adavad', 'Lasur'] },
  Aurangabad: { Paithan: ['Pachod', 'Bidkin'], Vaijapur: ['Lasurgaon', 'Shivur'] },
  Mumbai: { Andheri: ['Andheri East', 'Marol'], Vashi: ['Vashi', 'Turbhe'] },
}
export const districtNames = Object.keys(districts)

export const cropCategories = ['Vegetables', 'Fruits', 'Cereals', 'Pulses', 'Oilseeds', 'Spices', 'Cash Crops']

// price is ₹ per unit; demand weights how often the crop appears.
export const crops = [
  { id: 'onion', name: 'Onion', category: 'Vegetables', varieties: ['Red', 'White', 'Pink'], unit: 'Ton', price: [14000, 22000], image: onion, demand: 10 },
  { id: 'tomato', name: 'Tomato', category: 'Vegetables', varieties: ['Local', 'Hybrid', 'Cherry'], unit: 'Ton', price: [9000, 16000], image: tomato, demand: 8 },
  { id: 'banana', name: 'Banana', category: 'Fruits', varieties: ['G9', 'Robusta', 'Elaichi'], unit: 'Ton', price: [11000, 17000], demand: 6 },
  { id: 'wheat', name: 'Wheat', category: 'Cereals', varieties: ['Lokwan', 'Sharbati', 'Bansi'], unit: 'Ton', price: [23000, 29000], image: wheat, demand: 6 },
  { id: 'soybean', name: 'Soybean', category: 'Oilseeds', varieties: ['JS-335', 'JS-9560', 'MACS-1188'], unit: 'Quintal', price: [4400, 5600], image: soybean, demand: 5 },
  { id: 'grapes', name: 'Grapes', category: 'Fruits', varieties: ['Thompson', 'Sharad Seedless', 'Sonaka'], unit: 'Ton', price: [35000, 60000], demand: 4 },
  { id: 'pomegranate', name: 'Pomegranate', category: 'Fruits', varieties: ['Bhagwa', 'Ganesh', 'Arakta'], unit: 'Ton', price: [50000, 90000], demand: 3 },
  { id: 'sugarcane', name: 'Sugarcane', category: 'Cash Crops', varieties: ['Co-86032', 'Co-265'], unit: 'Ton', price: [3000, 3400], demand: 3 },
  { id: 'cotton', name: 'Cotton', category: 'Cash Crops', varieties: ['Bt', 'Desi'], unit: 'Quintal', price: [6800, 7800], image: cotton, demand: 3 },
  { id: 'chilli', name: 'Chilli', category: 'Spices', varieties: ['Green', 'Red', 'Byadgi'], unit: 'Ton', price: [35000, 55000], image: chilli, demand: 3 },
  { id: 'turmeric', name: 'Turmeric', category: 'Spices', varieties: ['Salem', 'Rajapuri'], unit: 'Quintal', price: [9000, 14000], image: turmeric, demand: 2 },
  { id: 'tur', name: 'Tur', category: 'Pulses', varieties: ['BSMR-736', 'Vipula'], unit: 'Quintal', price: [7000, 9500], demand: 2 },
  { id: 'jowar', name: 'Jowar', category: 'Cereals', varieties: ['Maldandi', 'Hybrid'], unit: 'Quintal', price: [2800, 3800], demand: 2 },
  { id: 'rice', name: 'Rice', category: 'Cereals', varieties: ['Indrayani', 'Kolam', 'Basmati'], unit: 'Quintal', price: [3200, 5200], image: rice, demand: 2 },
  { id: 'potato', name: 'Potato', category: 'Vegetables', varieties: ['Jyoti', 'Kufri'], unit: 'Ton', price: [12000, 18000], image: potato, demand: 2 },
  { id: 'mango', name: 'Mango', category: 'Fruits', varieties: ['Alphonso', 'Kesar'], unit: 'Ton', price: [60000, 110000], image: mango, demand: 2 },
  { id: 'brinjal', name: 'Brinjal', category: 'Vegetables', varieties: ['Hybrid', 'Local'], unit: 'Ton', price: [8000, 13000], demand: 2 },
  { id: 'cabbage', name: 'Cabbage', category: 'Vegetables', varieties: ['Local', 'Golden Acre'], unit: 'Ton', price: [6000, 10000], demand: 1 },
]
export const cropById = Object.fromEntries(crops.map((crop) => [crop.id, crop]))

export const grades = ['A Grade', 'B Grade', 'C Grade', 'Export Quality']
export const units = ['Ton', 'Quintal', 'Kg']
export const irrigationTypes = ['Drip', 'Sprinkler', 'Canal', 'Well', 'Rain-fed']
export const businessTypes = ['Trader', 'Wholesaler', 'Processor', 'Retailer', 'Exporter']
export const companyTypes = ['Proprietorship', 'Partnership', 'Private Ltd.', 'LLP', 'FPO']
export const purchaseVolumes = ['Below 100 Ton', '100 - 500 Ton', '500 - 1,000 Ton', 'Above 1,000 Ton']
export const languages = ['Marathi', 'Hindi', 'English']
export const sources = { android: 'Android App', web: 'Web', ios: 'iOS App', admin: 'Added by Admin' }

export const firstNames = {
  male: ['Ramesh', 'Suresh', 'Mahesh', 'Ganesh', 'Anil', 'Sunil', 'Vijay', 'Sanjay', 'Prakash', 'Dnyaneshwar', 'Balasaheb', 'Rohan', 'Kiran', 'Amit', 'Sachin', 'Nitin', 'Dattatray', 'Shivaji', 'Tukaram', 'Vitthal', 'Arjun', 'Pandurang', 'Rahul', 'Yogesh', 'Santosh'],
  female: ['Sunita', 'Lata', 'Meera', 'Priya', 'Sneha', 'Kavita', 'Asha', 'Savita', 'Neha', 'Pooja', 'Rekha', 'Manisha', 'Vaishali', 'Sangita', 'Jyoti'],
}
export const surnames = ['Patil', 'Jadhav', 'Pawar', 'Shinde', 'Kale', 'More', 'Deshmukh', 'Kamble', 'Gaikwad', 'Bhosale', 'Chavan', 'Mali', 'Kulkarni', 'Shah', 'Bhatia', 'Desai', 'Wagh', 'Thorat', 'Salunkhe', 'Sawant', 'Kadam', 'Mane', 'Nikam', 'Kshirsagar']

export const companyWords = {
  first: ['FreshMart', 'AgroSupply', 'Green', 'Retail', 'FoodChain', 'Kisan', 'Sahyadri', 'Krishna', 'Deccan', 'Godavari', 'Shree', 'Annapurna', 'Bharat', 'Western'],
  second: ['Traders', 'Ltd', 'Foods', 'Mart', 'India', 'Agro Exports', 'Fresh', 'Produce Co.', 'Wholesale', 'Agri Hub'],
}

export const planSeed = [
  { id: 'free', name: 'Free Plan', userType: 'both', months: 1, price: 0, status: 'active', popular: false, benefits: ['List up to 3 crops', 'View buyer requirements', 'Basic support'] },
  { id: 'basic', name: 'Basic Plan', userType: 'farmer', months: 3, price: 499, status: 'active', popular: false, benefits: ['List up to 10 crops', 'View buyer requirements', 'Basic connections'] },
  { id: 'standard', name: 'Standard Plan', userType: 'both', months: 6, price: 999, status: 'active', popular: true, benefits: ['List up to 50 crops', 'Direct buyer connections', 'Priority in listings', 'View contact details'] },
  { id: 'premium', name: 'Premium Plan', userType: 'both', months: 12, price: 1999, status: 'active', popular: false, benefits: ['Unlimited crop listings', 'Priority support', 'Verified badge', 'Advanced analytics'] },
  { id: 'custom', name: 'Custom (Enterprise)', userType: 'buyer', months: 12, price: 0, status: 'inactive', popular: false, benefits: ['Dedicated account manager', 'Custom contract'] },
]

export const paymentMethods = ['UPI', 'Card', 'Net Banking', 'Wallet', 'Bank Transfer']
export const failureReasons = ['Payment declined', 'Insufficient balance', 'Bank timeout', 'UPI failed', 'User cancelled']
export const refundReasons = ['Plan not required', 'Duplicate payment', 'Wrong plan selected', 'Service not used', 'Other']


export const documentTypes = {
  farmer: ['Aadhaar Card', 'PAN Card', '7/12 Utara (Land Record)', 'Bank Passbook', 'Profile Photo'],
  buyer: ['Aadhaar Card', 'PAN Card', 'GST Certificate', 'Shop Act Licence', 'Cancelled Cheque'],
}
