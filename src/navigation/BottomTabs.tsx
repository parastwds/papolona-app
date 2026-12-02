import {
  createBottomTabNavigator,
  type BottomTabBarProps,
} from '@react-navigation/bottom-tabs';

import { RootTabParamList } from './types';
import { BOTTOMTABSCREN } from '@/constants/screens';
import CustomTabbar from './customBottom/CustomTabbar';
import { usePushNotifications } from '@/features/push/usePushNotifications';
import { useMembership } from '@/services/queries';

// SCREEN
import HomeTab from '@/features/home/screen/HomeTab';
import JournalTab from '@/features/journal/screen/JournalTab';
import DiscoverTab from '@/features/discover/screen/DiscoverTab';
import CollectTab from '@/features/collect/screen/CollectTab';
import MessagesTab from '@/features/messages/screen/MessagesTab';
import ProfileTab from '@/features/profile/screen/ProfileTab';

const Tab = createBottomTabNavigator<RootTabParamList>();

// Stable Tab bar render only once.
const rednerTabBar = (props: BottomTabBarProps) => {
  return <CustomTabbar {...props} />;
};

export default function BottomTabs() {
  // Signed in from here on: push notifications are set up, and a tapped one opens its screen.
  usePushNotifications();
  // Collectors don't read (Creative Investors do): no Journal tab for them.
  const readsNot = useMembership().data?.canRead === false;
  return (
    <Tab.Navigator tabBar={rednerTabBar} screenOptions={{ headerShown: false }}>
      <Tab.Screen
        name={BOTTOMTABSCREN.home}
        component={HomeTab}
        options={{ title: BOTTOMTABSCREN.home }}
      />
      {readsNot ? null : (
        <Tab.Screen
          name={BOTTOMTABSCREN.journal}
          component={JournalTab}
          options={{ title: BOTTOMTABSCREN.journal }}
        />
      )}
      <Tab.Screen
        name={BOTTOMTABSCREN.discover}
        component={DiscoverTab}
        options={{ title: BOTTOMTABSCREN.journal }}
      />
      <Tab.Screen
        name={BOTTOMTABSCREN.messages}
        component={MessagesTab}
        options={{ title: 'Messages' }}
      />
      <Tab.Screen
        name={BOTTOMTABSCREN.collect}
        component={CollectTab}
        options={{ title: BOTTOMTABSCREN.journal }}
      />
      <Tab.Screen
        name={BOTTOMTABSCREN.profile}
        component={ProfileTab}
        options={{ title: BOTTOMTABSCREN.journal }}
      />
    </Tab.Navigator>
  );
}
