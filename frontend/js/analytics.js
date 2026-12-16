/**
 * Vercel Web Analytics Initialization
 * This script loads and initializes Vercel Web Analytics for the application.
 */

(function() {
    // Initialize Vercel Analytics
    // The analytics will automatically track page views and Web Vitals
    window.va = window.va || function () { 
        (window.vaq = window.vaq || []).push(arguments); 
    };
    
    // For production deployments on Vercel, analytics will be automatically injected
    // This manual initialization serves as a fallback for local development
    if (typeof window !== 'undefined') {
        console.log('[Vercel Analytics] Initialized');
    }
})();
