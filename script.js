// This confirms the script is loaded.
console.log("JavaScript file loaded successfully!");

// Get a reference to the HTML form element.
const predictionForm = document.getElementById('prediction-form');

// Add an event listener to the form for the 'submit' event.
predictionForm.addEventListener('submit', function(event) {
    // Prevent the default form submission behavior.
    event.preventDefault();
    console.log("Form submission detected! Default action prevented.");

    // Gather and clean the form data.
    const formData = new FormData(predictionForm);
    const data = Object.fromEntries(formData.entries());
    for (const key in data) {
        data[key] = parseFloat(data[key]);
    }
    console.log("Gathered and cleaned form data:", data);

    // Construct the JSON payload.
    const jsonPayload = JSON.stringify(data);
    console.log("Constructed JSON Payload:", jsonPayload);

    // --- Use the fetch() API to send the POST request ---
    // The first argument is the URL of our Flask API's predict endpoint.
    // The second argument is an options object to configure the request.
    fetch('http://127.0.0.1:5000/predict', {
        method: 'POST', // We are sending data, so we use the POST method.
        headers: {
            // This header is crucial. It tells the server the body of our request is JSON.
            'Content-Type': 'application/json'
        },
        // The 'body' of the request is our serialized JSON payload.
        body: jsonPayload
    })
    .then(response => {
        // .then() is called when the server sends a response back.
        // First, check if the response was successful (HTTP status code 200-299).
        if (!response.ok) {
            // If the server response was not ok, we create our own error to be
            // caught by the .catch() block, so we can handle it in one place.
            throw new Error(`Server responded with an error: ${response.status}`);
        }
        // If the response is ok, we parse the JSON body of the response.
        // response.json() also returns a Promise, which is why we need another .then().
        return response.json();
    })
    .then(predictionData => {
        // This .then() is called when the response.json() Promise resolves.
        // 'predictionData' is now the JavaScript object sent back from our Flask API.
        console.log("Success! Received prediction from API:", predictionData);

        // Step 1: Get a reference to our result container div and other elements.
        const resultContainer = document.getElementById('result-container');
        const resultText = document.getElementById('result-text');
        const colorBox = document.getElementById('color-box');

        // Step 2: Extract the data we want to display from the response object.
        const label = predictionData.prediction_label;
        const confidenceNonDiabetic = (predictionData.confidence_scores['Non-Diabetic'] * 100).toFixed(2);
        const confidenceDiabetic = (predictionData.confidence_scores['Diabetic'] * 100).toFixed(2);

        // Step 3: Build the HTML string to display the result text.
        resultText.innerHTML = `
            <strong>Outcome:</strong> ${label} <br>
            <strong>Confidence Scores:</strong><br>
            Non-Diabetic: ${confidenceNonDiabetic}% <br>
            Diabetic: ${confidenceDiabetic}%
        `;

        // Step 4: Change the color of the indicator box based on prediction.
        if (label === 'Diabetic') {
            colorBox.className = "w-5 h-5 rounded bg-red-500 shadow-md";
        } else {
            colorBox.className = "w-5 h-5 rounded bg-green-500 shadow-md";
        }

        // Step 5: Make sure the result container is visible.
        resultContainer.classList.remove('hidden');
    })
    // In the next task, we will display this data on the webpage for the user.
    .catch(error => {
        // The .catch() block is executed if there's a network error (e.g., server is down)
        // or if we threw an error in the first .then() block.
        console.error("Error communicating with the API:", error);
    });
});
