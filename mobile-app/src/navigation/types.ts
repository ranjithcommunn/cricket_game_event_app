import { TypeKey } from '../config/types';

export type AuthStackParamList = {
  Login: undefined;
};

export type AdminTabParamList = {
  DashboardTab: undefined;
  AnalyticsTab: undefined;
};

export type HomeStackParamList = {
  Home: undefined;
  TypeUrlList: { type: TypeKey; label: string };
  WebViewScreen: { type: TypeKey; url: string };
};

export type UserTabParamList = {
  HomeStack: undefined;
  SettingsTab: undefined;
  AddUrlTab: undefined;
};
