module.exports = {
  project: {
    ios: {},
    android: {},
  },
  dependencies: {
    'react-native-iap': {
      platforms: {
        android: null, // Disable auto-linking on Android (we use Razorpay)
      },
    },
  },
  assets: ['./node_modules/react-native-vector-icons/Fonts/'],
};
