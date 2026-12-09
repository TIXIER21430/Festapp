import {getSharedFestappClient,getFestappConnection} from './supabaseClient.js';

export const festappConnection=getFestappConnection();
export const festappClient=getSharedFestappClient();
