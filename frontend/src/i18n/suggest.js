// Text for the search suggestions under the search boxes (Algorithm 7).

const en = {
  label: 'Suggestions',
  category: 'Category',
  place: 'Place',
  listings: (n) => (n === 1 ? '1 listing' : `${n} listings`),
  none: 'No listings yet',
}

const hi = {
  label: 'सुझाव',
  category: 'श्रेणी',
  place: 'जगह',
  listings: (n) => `${n} लिस्टिंग`,
  none: 'अभी कोई लिस्टिंग नहीं',
}

const mr = {
  label: 'सूचना',
  category: 'श्रेणी',
  place: 'ठिकाण',
  listings: (n) => `${n} लिस्टिंग`,
  none: 'अजून लिस्टिंग नाही',
}

export const suggestText = { en, hi, mr }
