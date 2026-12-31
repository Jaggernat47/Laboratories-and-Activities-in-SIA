import math
from flask import Flask, request, jsonify

app = Flask(__name__)

@app.route('/calculate', methods=['POST'])
def calculate():
    # Step 1: Extract data from request
    data = request.get_json()
    if not data:
        return jsonify({'status': 'error', 'message': 'No JSON payload provided'}), 400

    try:
        num1 = float(data.get('num1', 0))
        num2 = float(data.get('num2', 0))
    except (ValueError, TypeError):
        return jsonify({'status': 'error', 'message': 'Inputs must be valid numbers'}), 400

    operation = data.get('operation', 'add').lower()
    status = 'success'

    # Step 2: Process data (business logic + extensions)
    if operation == 'add':
        result = num1 + num2
    elif operation == 'subtract':
        result = num1 - num2
    elif operation == 'multiply':
        result = num1 * num2
    elif operation == 'divide':
        if num2 != 0:
            result = num1 / num2
        else:
            result = "Error: Division by zero"
            status = 'error'
    elif operation == 'modulo':
        if num2 != 0:
            result = num1 % num2
        else:
            result = "Error: Modulo by zero"
            status = 'error'
    elif operation == 'power':
        result = num1 ** num2
    elif operation == 'square_root':
        if num1 >= 0:
            result = math.sqrt(num1)
        else:
            result = "Error: Cannot take square root of a negative number"
            status = 'error'
    else:
        result = "Invalid operation"
        status = 'error'

    # Clean integer formatting if result is a whole number (e.g., 75.0 -> 75)
    if isinstance(result, float) and result.is_integer():
        result = int(result)

    # Step 3: Return response
    return jsonify({
        'status': status,
        'input': data,
        'result': result,
        'message': 'Python processed your request!'
    })

@app.route('/ping', methods=['GET'])
def ping():
    """Health check endpoint to verify Python service is running"""
    return jsonify({'status': 'Python is running!'})

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5001, debug=True)