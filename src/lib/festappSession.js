import {createFestappClient,getFestappConnection} from './supabaseClient.js';

export const festappConnection=getFestappConnection();
export const festappClient=createFestappClient();
